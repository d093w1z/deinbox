import { getUserId } from '@/lib/user-id';
import { db } from '@/lib/db';
import { BulkActionSchema } from '@/lib/bulk-action-schema';
import { buildMessageFilter, narrowsFilter } from '@/lib/message-filter';
import { NOT_TRASHED } from '@/lib/message-row';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

// What a bulk action is about to touch, so the confirmation can say more
// than a number. Takes the same body as the action and changes nothing.
export async function POST(req: NextRequest) {
    const session = await getServerSession();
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
    const userId = await getUserId(session.user.email);
    if (!userId) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    let conditions = ['user_id = $1', 'gmail_message_id = ANY($2)'];
    let values: unknown[] = [userId, parsed.data.messageIds];
    if (parsed.data.filter) {
        const built = await buildMessageFilter(userId, parsed.data.filter);
        if (!narrowsFilter(built.conditions)) {
            return NextResponse.json({ total: 0, categories: [], bytes: 0 });
        }
        conditions = built.conditions;
        values = built.values;
    } else {
        conditions.push(NOT_TRASHED);
    }

    const { rows } = await db.query<{
        category: string;
        count: string;
        bytes: string;
        oldest: Date | null;
    }>(
        `SELECT category, COUNT(*) AS count,
                COALESCE(SUM(size_bytes), 0) AS bytes, MIN(date) AS oldest
         FROM email_messages WHERE ${conditions.join(' AND ')}
         GROUP BY category ORDER BY count DESC`,
        values,
    );

    const oldest = rows
        .map((r) => r.oldest)
        .filter((d): d is Date => !!d)
        .sort((a, b) => +a - +b)[0];
    return NextResponse.json({
        total: rows.reduce((n, r) => n + Number(r.count), 0),
        bytes: rows.reduce((n, r) => n + Number(r.bytes), 0),
        oldest: oldest ?? null,
        categories: rows.map((r) => ({
            category: r.category,
            count: Number(r.count),
        })),
    });
}
