import { db } from '@/lib/db';
import { PRIORITY } from '@/jobs/email-sync.queue';
import { startJob } from '@/jobs/start-job';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export async function POST(_req: NextRequest) {
    const session = await getServerSession();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const userResult = await db.query<{ id: string }>(
            'SELECT id FROM users WHERE email = $1',
            [session.user.email],
        );
        if (!userResult.rows[0]) {
            return NextResponse.json(
                { error: 'User not found' },
                { status: 404 },
            );
        }
        const userId = userResult.rows[0].id;

        const jobId = await startJob(userId, 'suggestions', PRIORITY.NORMAL);
        if (!jobId) {
            return NextResponse.json(
                { error: 'A sync or analysis is already running' },
                { status: 409 },
            );
        }

        return NextResponse.json({
            success: true,
            jobId,
            message: 'Suggestions generation started in background',
        });
    } catch (error) {
        console.error('Failed to start suggestions generation:', error);
        return NextResponse.json(
            { error: 'Failed to start suggestions generation' },
            { status: 500 },
        );
    }
}
