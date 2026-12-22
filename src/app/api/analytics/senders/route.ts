import { getUserId } from '@/lib/user-id';
import { db } from '@/lib/db';
import { getCacheService, userCacheKey } from '@/lib/redis';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

interface SenderRow {
    sender_email: string;
    sender_name: string | null;
    total_emails: number;
    unread_count: number;
    total_size_bytes: string | number;
    last_email_date: Date;
    categories: Record<string, number> | null;
    excluded: boolean;
    total_senders: string;
}

const PAGE_SIZE = 100;
const MAX_LIMIT = 5000;

export async function GET(req: NextRequest) {
    const session = await getServerSession();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const limit = Math.min(
        Math.max(Number(req.nextUrl.searchParams.get('limit')) || PAGE_SIZE, 1),
        MAX_LIMIT,
    );

    const cache = getCacheService();
    const cacheKey = userCacheKey(
        session.user.email,
        'analytics',
        'senders',
        String(limit),
    );

    const cached = await cache.get(cacheKey);
    if (cached) return NextResponse.json(cached);

    try {
        const userId = await getUserId(session.user.email);
        if (!userId) {
            return NextResponse.json(
                { error: 'User not found' },
                { status: 404 },
            );
        }

        const senders = await db.query<SenderRow>(
            `SELECT s.sender_email, s.sender_name, s.total_emails, s.unread_count,
                    s.total_size_bytes, s.last_email_date, s.categories,
                    (x.sender_email IS NOT NULL) AS excluded,
                    COUNT(*) OVER() AS total_senders
             FROM sender_stats s
             LEFT JOIN cleanup_exclusions x
                    ON x.user_id = s.user_id AND x.sender_email = s.sender_email
             WHERE s.user_id = $1
             ORDER BY s.total_emails DESC, s.sender_email
             LIMIT $2`,
            [userId, limit],
        );

        const response = {
            senders: senders.rows,
            total: Number(senders.rows[0]?.total_senders ?? 0),
        };

        await cache.set(cacheKey, response, 300);

        return NextResponse.json(response);
    } catch (error) {
        console.error('Failed to get sender analytics:', error);
        return NextResponse.json(
            { error: 'Failed to get sender analytics' },
            { status: 500 },
        );
    }
}
