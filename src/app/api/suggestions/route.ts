import { getUserId } from '@/lib/user-id';
import { db } from '@/lib/db';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

interface CacheRow {
    cache_data: unknown;
    created_at: string;
}

interface JobRow {
    id: string;
    status: string;
    progress: number;
    total_items: number | null;
    processed_items: number;
    error_message: string | null;
    created_at: string;
}

// Reads the last generated suggestions result (from analysis_cache) plus
// the status of the most recent background job that produced it, rather
// than recomputing suggestions live on every page visit.
export async function GET(req: NextRequest) {
    const session = await getServerSession();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const userId = await getUserId(session.user.email);
        if (!userId) {
            return NextResponse.json(
                { error: 'User not found' },
                { status: 404 },
            );
        }

        // Polling for progress shouldn't download the whole result again.
        const statusOnly = req.nextUrl.searchParams.has('status');

        const [cacheResult, jobResult] = await Promise.all([
            db.query<CacheRow>(
                `SELECT cache_data, created_at FROM analysis_cache
                 WHERE user_id = $1 AND cache_key = 'suggestions'
                   AND NOT $2`,
                [userId, statusOnly],
            ),
            db.query<JobRow>(
                `SELECT id, status, progress, total_items, processed_items, error_message, created_at
                 FROM sync_jobs
                 WHERE user_id = $1 AND job_type = 'suggestions'
                 ORDER BY created_at DESC
                 LIMIT 1`,
                [userId],
            ),
        ]);

        return NextResponse.json({
            result: cacheResult.rows[0]?.cache_data ?? null,
            job: jobResult.rows[0] ?? null,
        });
    } catch (error) {
        console.error('Failed to get suggestions:', error);
        return NextResponse.json(
            { error: 'Failed to get suggestions' },
            { status: 500 },
        );
    }
}
