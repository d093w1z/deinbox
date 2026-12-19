import { toast } from 'sonner';
import type { BulkAction } from './bulk-action-schema';
import { MAX_BULK_IDS } from './bulk-action-schema';

interface Result {
    done: string[];
    inboxIds: string[];
    error?: string;
}

// Sends as many requests as the API's id limit needs, stopping at the first
// one that doesn't fully succeed.
async function send(action: BulkAction, ids: string[]): Promise<Result> {
    const result: Result = { done: [], inboxIds: [] };
    for (let i = 0; i < ids.length && !result.error; i += MAX_BULK_IDS) {
        const res = await fetch('/api/gmail/bulk-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action,
                messageIds: ids.slice(i, i + MAX_BULK_IDS),
            }),
        }).catch(() => null);
        const body = (await res?.json().catch(() => null)) as {
            success?: boolean;
            messageIds?: string[];
            inboxIds?: string[];
            message?: string;
            error?: string;
        } | null;

        result.done = result.done.concat(body?.messageIds ?? []);
        result.inboxIds = result.inboxIds.concat(body?.inboxIds ?? []);
        if (!res?.ok || !body?.success) {
            result.error =
                body?.message ?? body?.error ?? 'Something went wrong';
        }
    }
    return result;
}

const emails = (n: number) => `${n} email${n === 1 ? '' : 's'}`;

async function undo(
    action: 'delete' | 'archive',
    { done, inboxIds }: Result,
    onUndone?: () => void,
) {
    const inbox = new Set(inboxIds);
    const results =
        action === 'delete'
            ? [
                  await send('undelete', inboxIds),
                  await send(
                      'untrash',
                      done.filter((id) => !inbox.has(id)),
                  ),
              ]
            : [await send('unarchive', inboxIds)];

    const error = results.find((r) => r.error)?.error;
    if (error) toast.error('Undo failed', { description: error });
    else toast.success('Restored');
    onUndone?.();
}

// The one way the UI trashes or archives mail: confirms multi-message
// deletes, reports failures and offers undo.
export async function runBulkAction(
    action: 'delete' | 'archive',
    ids: string[],
    {
        onDone,
        onUndone,
    }: { onDone: (done: string[]) => void; onUndone?: () => void },
): Promise<void> {
    if (
        action === 'delete' &&
        ids.length > 1 &&
        !window.confirm(`Move ${emails(ids.length)} to Trash?`)
    ) {
        return;
    }

    const result = await send(action, ids);
    if (result.error) {
        toast.error(
            result.done.length
                ? `Only ${result.done.length} of ${emails(ids.length)} changed`
                : `Failed to ${action} ${emails(ids.length)}`,
            { description: result.error },
        );
    }
    if (!result.done.length) return;

    onDone(result.done);
    const count = emails(result.done.length);
    toast.success(
        action === 'delete' ? `Moved ${count} to Trash` : `Archived ${count}`,
        {
            duration: 15000,
            action: {
                label: 'Undo',
                onClick: () => void undo(action, result, onUndone),
            },
        },
    );
}
