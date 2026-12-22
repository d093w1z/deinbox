import { db } from '@/lib/db';
import { getUserId } from '@/lib/user-id';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

type Params = { params: Promise<{ id: string }> };

const Patch = z.strictObject({ enabled: z.boolean() });

async function owned(params: Params['params']) {
    const email = (await getServerSession())?.user?.email;
    const userId = email ? await getUserId(email) : null;
    const { id } = await params;
    // A malformed id would be a database error; it is just "not found".
    return userId && z.uuid().safeParse(id).success ? { userId, id } : null;
}

export async function PATCH(req: NextRequest, { params }: Params) {
    const rule = await owned(params);
    const body = Patch.safeParse(await req.json().catch(() => null));
    if (!rule || !body.success) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    const { rowCount } = await db.query(
        'UPDATE cleanup_rules SET enabled = $3 WHERE id = $1 AND user_id = $2',
        [rule.id, rule.userId, body.data.enabled],
    );
    return rowCount
        ? NextResponse.json({ success: true })
        : NextResponse.json({ error: 'Not found' }, { status: 404 });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
    const rule = await owned(params);
    if (!rule)
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    await db.query('DELETE FROM cleanup_rules WHERE id = $1 AND user_id = $2', [
        rule.id,
        rule.userId,
    ]);
    return NextResponse.json({ success: true });
}
