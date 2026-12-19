import { EmailSyncService } from '@/services/email-sync.service';
import type { BulkAction } from './bulk-action-schema';
import { db } from './db';
import type { GmailService } from './gmail';
import { getCacheService } from './redis';

// Gmail's batchModify limit, and so the most that can fail as one unit.
const BATCH_SIZE = 1000;

const emailSyncService = new EmailSyncService();

type BulkGmailMethod =
    | 'deleteMessages'
    | 'undeleteMessages'
    | 'archiveMessages'
    | 'unarchiveMessages';

// 'delete' moves to Trash (removes INBOX, adds TRASH) rather than
// permanently deleting — see the comment on GmailService.deleteMessages
// for why. 'undelete'/'unarchive' are its undo counterparts. Each SQL
// fragment applies the same label change to the synced Postgres copy,
// guarding against double-adding a label that's already present.
const ACTIONS: Record<
    BulkAction,
    { gmail: BulkGmailMethod; labelSql: string }
> = {
    delete: {
        gmail: 'deleteMessages',
        labelSql: `array_remove(labels, 'INBOX') || CASE WHEN 'TRASH' = ANY(labels) THEN ARRAY[]::text[] ELSE ARRAY['TRASH'] END`,
    },
    undelete: {
        gmail: 'undeleteMessages',
        labelSql: `array_remove(labels, 'TRASH') || CASE WHEN 'INBOX' = ANY(labels) THEN ARRAY[]::text[] ELSE ARRAY['INBOX'] END`,
    },
    archive: {
        gmail: 'archiveMessages',
        labelSql: `array_remove(labels, 'INBOX')`,
    },
    unarchive: {
        gmail: 'unarchiveMessages',
        labelSql: `labels || CASE WHEN 'INBOX' = ANY(labels) THEN ARRAY[]::text[] ELSE ARRAY['INBOX'] END`,
    },
};

// Changes Gmail a batch at a time and mirrors each batch in Postgres, so a
// failure part-way leaves both sides agreeing. Stops at the first failure:
// `done` lists what changed, and `error` is set if that isn't everything.
export async function applyBulkAction(
    gmail: GmailService,
    user: { id: string; email: string },
    action: BulkAction,
    messageIds: string[],
): Promise<{ done: string[]; error?: unknown }> {
    const { gmail: method, labelSql } = ACTIONS[action];
    let processed = 0;
    let error: unknown;

    try {
        while (processed < messageIds.length) {
            const batch = messageIds.slice(processed, processed + BATCH_SIZE);
            await gmail[method](batch);
            await db.query(
                `UPDATE email_messages SET labels = ${labelSql} WHERE user_id = $1 AND gmail_message_id = ANY($2)`,
                [user.id, batch],
            );
            processed += batch.length;
        }
    } catch (caught) {
        error = caught;
    }

    if (processed > 0) {
        await getCacheService().invalidateUserCache(user.email);
        await emailSyncService.computeSenderStats(user.id);
    }

    return { done: messageIds.slice(0, processed), error };
}
