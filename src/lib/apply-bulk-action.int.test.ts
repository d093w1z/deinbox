import { describe, expect, it, vi } from 'vitest';
import { createUser, getMessages, insertMessage } from '../../test/helpers';
import { applyBulkAction } from './apply-bulk-action';
import { db } from './db';
import type { GmailService } from './gmail';

describe('applyBulkAction', () => {
    it('leaves Postgres matching Gmail when a later batch fails', async () => {
        const { id } = await createUser();
        await insertMessage(id, 'first', { labels: ['INBOX'] });
        await insertMessage(id, 'last', { labels: ['INBOX'] });
        const ids = [
            'first',
            ...Array.from({ length: 999 }, (_, i) => `filler${i}`),
            'last',
        ];
        const deleteMessages = vi
            .fn()
            .mockResolvedValueOnce(undefined)
            .mockRejectedValueOnce(new Error('rate limited'));

        const { done, inboxIds, error } = await applyBulkAction(
            { deleteMessages } as unknown as GmailService,
            { id, email: 'nobody@example.com' },
            'delete',
            ids,
        );

        expect(done).toEqual(ids.slice(0, 1000));
        expect(inboxIds).toEqual(['first']);
        expect(error).toBeDefined();
        const { rows } = await db.query(
            `SELECT gmail_message_id AS id, labels FROM email_messages
             WHERE user_id = $1 ORDER BY 1`,
            [id],
        );
        expect(rows).toEqual([
            { id: 'first', labels: ['TRASH'] },
            { id: 'last', labels: ['INBOX'] },
        ]);
    });

    it('marks messages read and unread in Gmail and Postgres', async () => {
        const { id } = await createUser();
        await insertMessage(id, 'new', { labels: ['INBOX', 'UNREAD'] });
        await insertMessage(id, 'old', { labels: ['INBOX'] });
        const markMessagesRead = vi.fn().mockResolvedValue(undefined);
        const gmail = { markMessagesRead } as unknown as GmailService;
        const user = { id, email: 'nobody@example.com' };
        const state = async () =>
            Object.fromEntries(
                (await getMessages(id)).map((m) => [
                    m.gmail_message_id,
                    [m.is_unread, m.labels.includes('UNREAD')],
                ]),
            );

        await applyBulkAction(gmail, user, 'markRead', ['new', 'old']);
        expect(markMessagesRead).toHaveBeenLastCalledWith(['new', 'old'], true);
        expect(await state()).toEqual({
            new: [false, false],
            old: [false, false],
        });

        await applyBulkAction(gmail, user, 'markUnread', ['old', 'old']);
        expect(markMessagesRead).toHaveBeenLastCalledWith(
            ['old', 'old'],
            false,
        );
        expect((await state()).old).toEqual([true, true]);
    });
});
