import { getUserId } from '@/lib/user-id';
import { handleApiError } from '@/app/api/_utils/handle-api-error';
import { authOptions } from '@/lib/auth';
import type { BulkAction } from '@/lib/bulk-action-schema';
import { BulkActionSchema } from '@/lib/bulk-action-schema';
import { db } from '@/lib/db';
import { getGmailService } from '@/lib/gmail';
import { resolveFilteredMessageIds } from '@/lib/message-filter';
import { getCacheService } from '@/lib/redis';
import { EmailSyncService } from '@/services/email-sync.service';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

const emailSyncService = new EmailSyncService();

type BulkGmailMethod =
    | 'deleteMessages'
    | 'undeleteMessages'
    | 'archiveMessages'
    | 'unarchiveMessages';

// 'delete' moves to Trash (removes INBOX, adds TRASH) rather than
// permanently deleting — see the comment on GmailService.deleteMessages
// for why. 'undelete'/'unarchive' are this route's undo counterparts.
// Each SQL fragment keeps the synced Postgres copy of `labels` in sync
// with the same label change just made against live Gmail, guarding
// against double-adding a label that's already present.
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

export async function POST(req: NextRequest) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const parsed = BulkActionSchema.safeParse(
        await req.json().catch(() => null),
    );
    if (!parsed.success) {
        return NextResponse.json(
            { error: 'Invalid request body' },
            { status: 400 },
        );
    }
    const { action, messageIds: requestedIds, filter } = parsed.data;

    try {
        const userId = await getUserId(session.user.email);
        if (!userId) {
            return NextResponse.json(
                { error: 'User not found' },
                { status: 404 },
            );
        }

        const messageIds = filter
            ? await resolveFilteredMessageIds(userId, filter)
            : requestedIds!;

        if (messageIds.length === 0) {
            return NextResponse.json({
                success: true,
                processed: 0,
                messageIds: [],
            });
        }

        const { gmail: gmailMethod, labelSql } = ACTIONS[action];
        const gmail = await getGmailService();
        await gmail[gmailMethod](messageIds);

        const cache = getCacheService();
        await cache.invalidateUserCache(session.user.email);

        // Keep the synced Postgres copy consistent with the mutation that just
        // happened against live Gmail, so analytics-backed pages don't show
        // stale rows until the next scheduled sync.
        await db.query(
            `UPDATE email_messages SET labels = ${labelSql} WHERE user_id = $1 AND gmail_message_id = ANY($2)`,
            [userId, messageIds],
        );
        await emailSyncService.computeSenderStats(userId);

        // Returned so the client can offer "Undo" without having to already
        // know the full id list itself — important for the filter-resolved
        // path, where it never did.
        return NextResponse.json({
            success: true,
            processed: messageIds.length,
            messageIds,
        });
    } catch (error) {
        return handleApiError(error);
    }
}
