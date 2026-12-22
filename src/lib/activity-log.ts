import type { BulkAction } from './bulk-action-schema';
import { db } from './db';

// Entries older than this are dropped whenever a new one is written.
const RETENTION_DAYS = 90;

// Records what a bulk action did. Only counts are kept; a failure here must
// never turn a finished action into an error, so it is logged and ignored.
export async function recordActivity(
    userId: string,
    action: BulkAction,
    requested: number,
    doneIds: string[],
): Promise<void> {
    if (requested === 0) return;
    try {
        const { rows } = await db.query<{ category: string; n: string }>(
            `SELECT category, COUNT(*) AS n FROM email_messages
             WHERE user_id = $1 AND gmail_message_id = ANY($2)
             GROUP BY category`,
            [userId, doneIds],
        );
        await db.query(
            `INSERT INTO activity_log
                 (user_id, action, requested, succeeded, failed, categories)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
                userId,
                action,
                requested,
                doneIds.length,
                requested - doneIds.length,
                JSON.stringify(
                    Object.fromEntries(rows.map((r) => [r.category, +r.n])),
                ),
            ],
        );
        await db.query(
            `DELETE FROM activity_log
             WHERE user_id = $1 AND created_at < NOW() - make_interval(days => $2)`,
            [userId, RETENTION_DAYS],
        );
    } catch (error) {
        console.error('Failed to record activity:', error);
    }
}

const emails = (n: number) =>
    `${n.toLocaleString('en-US')} email${n === 1 ? '' : 's'}`;

// The sentence shown for an entry.
export function describeActivity(action: string, succeeded: number): string {
    const n = emails(succeeded);
    switch (action) {
        case 'delete':
            return `Moved ${n} to Trash`;
        case 'archive':
            return `Archived ${n}`;
        case 'markRead':
            return `Marked ${n} as read`;
        case 'markUnread':
            return `Marked ${n} as unread`;
        case 'undelete':
            return `Restored ${n} to the inbox`;
        case 'unarchive':
            return `Moved ${n} back to the inbox`;
        case 'untrash':
            return `Restored ${n} from Trash`;
        default:
            return `Changed ${n}`;
    }
}
