import { emailSyncQueue } from '@/jobs/email-sync.queue';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// For container health checks. Unauthenticated, so it says nothing beyond
// whether the database and the job queue answer. The cache is left out: the
// app works without it.
export async function GET() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([
            Promise.all([db.query('SELECT 1'), emailSyncQueue.client.ping()]),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('Timed out')), 3000);
            }),
        ]);
        return NextResponse.json({ ok: true });
    } catch (error) {
        console.error('Health check failed:', error);
        return NextResponse.json({ ok: false }, { status: 503 });
    } finally {
        clearTimeout(timer);
    }
}
