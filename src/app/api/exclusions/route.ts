import { db } from '@/lib/db';
import { getCacheService } from '@/lib/redis';
import { getUserId } from '@/lib/user-id';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const Body = z.strictObject({ sender: z.string().trim().min(1).max(255) });

async function userFor() {
    const session = await getServerSession();
    const email = session?.user?.email;
    const id = email ? await getUserId(email) : null;
    return email && id ? { email, id } : null;
}

// Excluded senders are left out of suggestions and of cleanup rules.
export async function GET() {
    const user = await userFor();
    if (!user)
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { rows } = await db.query<{ sender_email: string }>(
        'SELECT sender_email FROM cleanup_exclusions WHERE user_id = $1 ORDER BY sender_email',
        [user.id],
    );
    return NextResponse.json({ senders: rows.map((r) => r.sender_email) });
}

async function change(req: NextRequest, sql: string) {
    const user = await userFor();
    if (!user)
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) {
        return NextResponse.json(
            { error: 'Invalid request body' },
            { status: 400 },
        );
    }
    await db.query(sql, [user.id, body.data.sender]);
    await getCacheService().invalidateUserCache(user.email);
    return NextResponse.json({ success: true });
}

export const POST = (req: NextRequest) =>
    change(
        req,
        `INSERT INTO cleanup_exclusions (user_id, sender_email) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
    );

export const DELETE = (req: NextRequest) =>
    change(
        req,
        'DELETE FROM cleanup_exclusions WHERE user_id = $1 AND sender_email = $2',
    );
