import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runBulkAction } from './bulk-action-client';
import { MAX_BULK_IDS } from './bulk-action-schema';
import { registerConfirmHost } from './confirm-dialog';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

type Body = { action: string; messageIds: string[] };

// Pretends every other message was in the inbox.
function stubApi() {
    const sent: Body[] = [];
    vi.stubGlobal('fetch', (url: string, init: { body: string }) => {
        if (url.includes('bulk-preview')) {
            return Promise.resolve(
                Response.json({
                    total: 2,
                    bytes: 2048,
                    oldest: null,
                    categories: [{ category: 'promotions', count: 2 }],
                }),
            );
        }
        const body = JSON.parse(init.body) as Body;
        sent.push(body);
        return Promise.resolve(
            Response.json({
                success: true,
                messageIds: body.messageIds,
                inboxIds: body.messageIds.filter((_, i) => i % 2 === 0),
            }),
        );
    });
    return sent;
}

describe('runBulkAction', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('does nothing if a bulk delete is not confirmed', async () => {
        const sent = stubApi();
        vi.stubGlobal('window', { confirm: () => false });

        await runBulkAction('delete', ['a', 'b'], { onDone: vi.fn() });

        expect(sent).toEqual([]);
    });

    it('shows what a bulk delete covers before asking', async () => {
        const sent = stubApi();
        let shown: { title: string; details?: string[] } | undefined;
        registerConfirmHost((request) => {
            shown = request ?? undefined;
            request?.resolve(false);
        });

        await runBulkAction('delete', ['a', 'b'], { onDone: vi.fn() });
        registerConfirmHost(null);

        expect(shown?.title).toBe('Move 2 emails to Trash?');
        expect(shown?.details).toEqual(['2 promotions', 'Size: 2.0 KB']);
        expect(sent).toEqual([]);
    });

    it('marks as read without confirming or offering undo', async () => {
        const sent = stubApi();
        const confirm = vi.fn();
        vi.stubGlobal('window', { confirm });
        const onDone = vi.fn();

        await runBulkAction('markRead', ['a', 'b'], { onDone });

        expect(confirm).not.toHaveBeenCalled();
        expect(sent[0].action).toBe('markRead');
        expect(onDone).toHaveBeenCalledWith(['a', 'b']);
        expect(toast.success).toHaveBeenLastCalledWith(
            'Marked 2 emails as read',
        );
    });

    it('splits selections larger than the API accepts', async () => {
        const sent = stubApi();
        const onDone = vi.fn();
        const ids = Array.from({ length: MAX_BULK_IDS + 1 }, (_, i) => `${i}`);

        await runBulkAction('archive', ids, { onDone });

        expect(sent.map((b) => b.messageIds.length)).toEqual([MAX_BULK_IDS, 1]);
        expect(onDone).toHaveBeenCalledWith(ids);
    });

    it('sends a filter instead of ids for a group', async () => {
        const fetch = vi.fn().mockResolvedValue(Response.json({}));
        vi.stubGlobal('fetch', fetch);

        await runBulkAction(
            'archive',
            { filter: { sender: 'a@b.com' }, count: 3 },
            { onDone: vi.fn() },
        );

        expect(fetch.mock.calls[0]?.[1]).toMatchObject({
            body: '{"action":"archive","filter":{"sender":"a@b.com"}}',
        });
    });

    it('undoes a delete without moving archived mail to the inbox', async () => {
        const sent = stubApi();
        vi.stubGlobal('window', { confirm: () => true });
        const onUndone = vi.fn();

        await runBulkAction('delete', ['inbox', 'archived'], {
            onDone: vi.fn(),
            onUndone,
        });
        const [, options] = vi.mocked(toast.success).mock.lastCall!;
        (options!.action as unknown as { onClick: () => void }).onClick();
        await vi.waitFor(() => expect(onUndone).toHaveBeenCalled());

        expect(sent.slice(1)).toEqual([
            { action: 'undelete', messageIds: ['inbox'] },
            { action: 'untrash', messageIds: ['archived'] },
        ]);
    });
});
