import { toast } from 'sonner';
import { confirmAction } from './confirm-dialog';
import { formatBytes } from './format-bytes';
import type { BulkAction } from './bulk-action-schema';
import type { BulkFilter } from './bulk-action-schema';
import { MAX_BULK_IDS } from './bulk-action-schema';

interface Result {
    done: string[];
    inboxIds: string[];
    error?: string;
}

// Either the messages themselves, or a filter the server resolves, so pages
// showing groups never have to download every id.
export type BulkTarget = string[] | { filter: BulkFilter; count: number };

// Sends as many requests as the API's id limit needs, stopping at the first
// one that doesn't fully succeed.
async function send(action: BulkAction, target: BulkTarget): Promise<Result> {
    const bodies: object[] = [];
    if (Array.isArray(target)) {
        for (let i = 0; i < target.length; i += MAX_BULK_IDS) {
            bodies.push({ messageIds: target.slice(i, i + MAX_BULK_IDS) });
        }
    } else {
        bodies.push({ filter: target.filter });
    }

    const result: Result = { done: [], inboxIds: [] };
    for (const request of bodies) {
        const res = await fetch('/api/gmail/bulk-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, ...request }),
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
            break;
        }
    }
    return result;
}

export interface Preview {
    total: number;
    bytes: number;
    oldest: string | null;
    categories: { category: string; count: number }[];
}

// What an action would touch, from the server's copy of the messages.
export async function fetchPreview(
    target: BulkTarget,
): Promise<Preview | null> {
    if (Array.isArray(target) && target.length > MAX_BULK_IDS) return null;
    const body = Array.isArray(target)
        ? { messageIds: target }
        : { filter: target.filter };
    const res = await fetch('/api/analytics/bulk-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', ...body }),
    }).catch(() => null);
    const preview = (await res?.json().catch(() => null)) as Preview | null;
    return res?.ok && preview?.categories?.length ? preview : null;
}

export async function previewLines(target: BulkTarget): Promise<string[]> {
    const preview = await fetchPreview(target);
    return preview ? describePreview(preview) : [];
}

export function describePreview(preview: Preview): string[] {
    const lines = preview.categories.map(
        (c) => `${c.count.toLocaleString('en-US')} ${c.category}`,
    );
    lines.push(`Size: ${formatBytes(preview.bytes)}`);
    if (preview.oldest) {
        lines.push(
            `Oldest: ${new Date(preview.oldest).toLocaleDateString('en-US')}`,
        );
    }
    return lines;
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
    action: 'delete' | 'archive' | 'markRead' | 'markUnread',
    target: BulkTarget,
    {
        onDone,
        onUndone,
    }: { onDone: (done: string[]) => void; onUndone?: () => void },
): Promise<void> {
    const total = Array.isArray(target) ? target.length : target.count;
    if (
        action === 'delete' &&
        total > 1 &&
        !(await confirmAction({
            title: `Move ${emails(total)} to Trash?`,
            description:
                'You can undo this for 15 seconds after, and Gmail keeps trashed mail for 30 days before removing it.',
            details: await previewLines(target),
            confirmLabel: `Move ${emails(total)} to Trash`,
            destructive: true,
        }))
    ) {
        return;
    }

    const result = await send(action, target);
    if (result.error) {
        toast.error(
            result.done.length
                ? `Only ${result.done.length} of ${emails(total)} changed`
                : `Failed to ${action} ${emails(total)}`,
            { description: result.error },
        );
    }
    if (!result.done.length) return;

    onDone(result.done);
    const count = emails(result.done.length);
    if (action === 'markRead' || action === 'markUnread') {
        // Harmless and undone by the opposite button, so no undo toast.
        toast.success(
            `Marked ${count} as ${action === 'markRead' ? 'read' : 'unread'}`,
        );
        return;
    }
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
