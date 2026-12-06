import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { db } from '@/lib/db';
import { PRIORITY } from '@/jobs/email-sync.queue';
import { startJob } from '@/jobs/start-job';

export async function POST(_req: NextRequest) {
    const session = await getServerSession();

    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        // Get user
        const userResult = await db.query<{
            id: string;
            history_id: string | null;
        }>('SELECT id, history_id FROM users WHERE email = $1', [
            session.user.email,
        ]);

        if (!userResult.rows[0]) {
            return NextResponse.json(
                { error: 'User not found' },
                { status: 404 },
            );
        }

        const user = userResult.rows[0];

        // Determine sync type. Whether a previous sync fully succeeded is
        // irrelevant here — what matters is whether we have a history_id
        // checkpoint to diff from. A prior run that synced 49,970 of 50,000
        // messages (and got marked 'failed' for the stragglers) still left
        // behind a perfectly usable checkpoint; forcing a full re-sync in
        // that case would just re-fetch everything for no benefit.
        const syncType = user.history_id ? 'incremental' : 'full';

        const jobId = await startJob(user.id, syncType, PRIORITY.HIGH);
        if (!jobId) {
            return NextResponse.json(
                { error: 'Sync already in progress' },
                { status: 409 },
            );
        }

        return NextResponse.json({
            success: true,
            jobId,
            syncType,
            message: 'Sync started in background',
        });
    } catch (error) {
        console.error('Failed to start sync:', error);
        return NextResponse.json(
            { error: 'Failed to start sync' },
            { status: 500 },
        );
    }
}
