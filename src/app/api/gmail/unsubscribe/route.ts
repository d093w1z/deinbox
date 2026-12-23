import { rateLimit } from '@/lib/rate-limit';
import { authOptions } from '@/lib/auth';
import { getGmailService } from '@/lib/gmail';
import { sendOneClickUnsubscribe } from '@/lib/unsubscribe';
import { getServerSession } from 'next-auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '../../_utils/handle-api-error';

const UnsubscribeRequestSchema = z.object({
    messageId: z.string().regex(/^[\w-]{1,64}$/),
});

export async function GET(_req: NextRequest) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const limited = await rateLimit(session.user.email, 'unsubscribeScan');
    if (limited) return limited;

    try {
        const gmail = await getGmailService();
        return NextResponse.json(await gmail.getUnsubscribeInfo());
    } catch (error) {
        return handleApiError(error);
    }
}

// Takes a message id rather than a URL, so the only links we ever request
// are ones found in the user's own mail.
export async function POST(req: NextRequest) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const limited = await rateLimit(session.user.email, 'unsubscribe');
    if (limited) return limited;

    const body = UnsubscribeRequestSchema.safeParse(
        await req.json().catch(() => null),
    );
    if (!body.success) {
        return NextResponse.json(
            { error: 'Message ID required' },
            { status: 400 },
        );
    }

    try {
        const gmail = await getGmailService();
        const url = await gmail.getOneClickUnsubscribeUrl(body.data.messageId);
        if (!url) {
            return NextResponse.json(
                { error: 'Sender does not support one-click unsubscribe' },
                { status: 400 },
            );
        }

        const ok = await sendOneClickUnsubscribe(url).catch((error) => {
            console.error('One-click unsubscribe failed:', error);
            return false;
        });
        return ok
            ? NextResponse.json({ success: true })
            : NextResponse.json(
                  { error: 'Failed to unsubscribe' },
                  { status: 502 },
              );
    } catch (error) {
        return handleApiError(error);
    }
}
