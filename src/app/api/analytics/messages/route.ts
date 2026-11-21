import { db } from '@/lib/db';
import { buildMessageFilter } from '@/lib/message-filter';
import type { MessageRow } from '@/lib/message-row';
import { mapMessageRowToEmail } from '@/lib/message-row';
import { EmailSchema } from '@/types/EmailSchema';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const MessagesResponseSchema = z.object({
    emails: z.array(EmailSchema),
    total: z.number(),
});

const UserIdSchema = z.object({ id: z.string().uuid() });

interface MessageRowWithCount extends MessageRow {
    total_count: string;
}

const SORTABLE_COLUMNS: Record<string, string> = {
    date: 'date',
    from: 'sender_email',
    subject: 'subject',
    category: 'category',
    isUnread: 'is_unread',
    size: 'size_bytes',
};

export async function GET(req: NextRequest) {
    const session = await getServerSession();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const days = searchParams.get('days');
    const direction =
        searchParams.get('direction') === 'older' ? 'older' : 'newer';
    const category = searchParams.get('category');
    const hasAttachment = searchParams.get('hasAttachment') === 'true';
    const unreadOnly = searchParams.get('unreadOnly') === 'true';
    const q = searchParams.get('q')?.trim();
    const sender = searchParams.get('sender')?.trim();
    const label = searchParams.get('label')?.trim();
    const ids = searchParams.get('ids')?.split(',').filter(Boolean);
    const limit = Math.min(
        Number(searchParams.get('limit') ?? '50') || 50,
        1000,
    );
    const page = Math.max(Number(searchParams.get('page') ?? '1') || 1, 1);
    const sortColumn =
        SORTABLE_COLUMNS[searchParams.get('sort') ?? ''] ?? 'date';
    const sortDir = searchParams.get('dir') === 'asc' ? 'ASC' : 'DESC';

    try {
        const userResult = await db.query(
            'SELECT id FROM users WHERE email = $1',
            [session.user.email],
        );
        const users = UserIdSchema.array().parse(userResult.rows);

        if (!users[0]) {
            return NextResponse.json(
                { error: 'User not found' },
                { status: 404 },
            );
        }

        const { conditions, values: params } = await buildMessageFilter(
            users[0].id,
            {
                days,
                direction,
                category,
                hasAttachment,
                unreadOnly,
                q,
                sender,
                label,
                ids,
            },
        );

        params.push(limit, (page - 1) * limit);

        const result = await db.query<MessageRowWithCount>(
            `SELECT
                gmail_message_id, gmail_thread_id, subject, sender_email,
                sender_name, recipient_emails, date, snippet, size_bytes,
                labels, category, is_unread, has_attachment,
                COUNT(*) OVER() AS total_count
             FROM email_messages
             WHERE ${conditions.join(' AND ')}
             ORDER BY ${sortColumn} ${sortDir}
             LIMIT $${params.length - 1} OFFSET $${params.length}`,
            params,
        );

        const emails = result.rows.map(mapMessageRowToEmail);

        const total = Number(result.rows[0]?.total_count ?? 0);

        const response = MessagesResponseSchema.parse({ emails, total });
        return NextResponse.json(response);
    } catch (error) {
        console.error('Failed to get message analytics:', error);
        return NextResponse.json(
            { error: 'Failed to get message analytics' },
            { status: 500 },
        );
    }
}
