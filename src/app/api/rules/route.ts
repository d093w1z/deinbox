import {
    RuleActionSchema,
    RuleConditionsSchema,
} from '@/lib/bulk-action-schema';
import { db } from '@/lib/db';
import { getUserId } from '@/lib/user-id';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const MAX_RULES = 50;

const NewRule = z.strictObject({
    name: z.string().trim().min(1).max(80),
    action: RuleActionSchema,
    conditions: RuleConditionsSchema,
});

async function currentUserId() {
    const email = (await getServerSession())?.user?.email;
    return email ? getUserId(email) : null;
}

export async function GET() {
    const userId = await currentUserId();
    if (!userId)
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { rows } = await db.query(
        `SELECT id, name, action, conditions, enabled FROM cleanup_rules
         WHERE user_id = $1 ORDER BY created_at`,
        [userId],
    );
    return NextResponse.json({ rules: rows });
}

export async function POST(req: NextRequest) {
    const userId = await currentUserId();
    if (!userId)
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = NewRule.safeParse(await req.json().catch(() => null));
    if (!body.success) {
        return NextResponse.json({ error: 'Invalid rule' }, { status: 400 });
    }
    const { rows } = await db.query<{ id: string }>(
        `INSERT INTO cleanup_rules (user_id, name, action, conditions)
         SELECT $1, $2, $3, $4
         WHERE (SELECT COUNT(*) FROM cleanup_rules WHERE user_id = $1) < ${MAX_RULES}
         RETURNING id`,
        [userId, body.data.name, body.data.action, body.data.conditions],
    );
    if (!rows[0]) {
        return NextResponse.json(
            { error: `You can have at most ${MAX_RULES} rules` },
            { status: 409 },
        );
    }
    return NextResponse.json({ id: rows[0].id }, { status: 201 });
}
