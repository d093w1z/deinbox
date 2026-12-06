import { db } from '@/lib/db';
import { updateJobStatus } from '@/lib/sync-job';
import type { EmailSyncJob } from './email-sync.queue';
import { emailSyncQueue, enqueueSyncJob } from './email-sync.queue';

const JOB_TYPES: Record<EmailSyncJob['syncType'], string> = {
    full: 'full_sync',
    incremental: 'incremental_sync',
    suggestions: 'suggestions',
};

// If the queue no longer knows about a job, or has given up on it, nothing
// is ever going to finish it. Very new rows may just not be queued yet.
async function failDeadJobs(userId: string): Promise<void> {
    const { rows } = await db.query<{ id: string }>(
        `SELECT id FROM sync_jobs
         WHERE user_id = $1 AND status IN ('pending', 'processing')
           AND created_at < NOW() - INTERVAL '1 minute'`,
        [userId],
    );
    for (const { id } of rows) {
        const job = await emailSyncQueue.getJob(id);
        if (!job || (await job.isFailed()) || (await job.isCompleted())) {
            await updateJobStatus(
                id,
                'failed',
                0,
                undefined,
                'The job stopped unexpectedly',
            );
        }
    }
}

// Records and queues a job. Returns null if the user already has one
// running: a unique index allows a single active job per user.
export async function startJob(
    userId: string,
    syncType: EmailSyncJob['syncType'],
    priority: number,
): Promise<string | null> {
    await failDeadJobs(userId);

    let jobId: string;
    try {
        const { rows } = await db.query<{ id: string }>(
            `INSERT INTO sync_jobs (user_id, job_type, status)
             VALUES ($1, $2, 'pending') RETURNING id`,
            [userId, JOB_TYPES[syncType]],
        );
        jobId = rows[0].id;
    } catch (error) {
        if ((error as { code?: string }).code === '23505') return null;
        throw error;
    }

    try {
        await enqueueSyncJob(userId, syncType, jobId, priority);
    } catch (error) {
        await updateJobStatus(
            jobId,
            'failed',
            0,
            undefined,
            'Could not queue the job',
        );
        throw error;
    }
    return jobId;
}
