import { rateLimit } from '@/lib/rate-limit';
import { getUserId } from '@/lib/user-id';
import { handleApiError } from '@/app/api/_utils/handle-api-error';
import { applyBulkAction } from '@/lib/apply-bulk-action';
import { authOptions } from '@/lib/auth';
import { BulkActionSchema } from '@/lib/bulk-action-schema';
import { getGmailService } from '@/lib/gmail';
import { resolveFilteredMessageIds } from '@/lib/message-filter';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const limited = await rateLimit(session.user.email, 'bulkAction');
    if (limited) return limited;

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
                inboxIds: [],
            });
        }

        const { done, inboxIds, error } = await applyBulkAction(
            await getGmailService(),
            { id: userId, email: session.user.email },
            action,
            messageIds,
        );
        if (error && done.length === 0) return handleApiError(error);
        if (error) console.error('Bulk action partly failed:', error);

        // The ids let the client offer "Undo", including on the
        // filter-resolved path, where it never had them.
        return NextResponse.json({
            success: !error,
            processed: done.length,
            messageIds: done,
            inboxIds,
        });
    } catch (error) {
        return handleApiError(error);
    }
}
