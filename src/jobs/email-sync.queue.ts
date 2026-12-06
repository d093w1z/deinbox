// jobs/email-sync.queue.ts
import Bull from 'bull';

if (!process.env.REDIS_BULLMQ_URL) {
    throw new Error('REDIS_BULLMQ_URL is not set in environment variables.');
}

export interface EmailSyncJob {
    userId: string;
    syncType: 'full' | 'incremental' | 'suggestions';
    syncJobId: string;
    priority?: number;
}

// Create queue
export const emailSyncQueue = new Bull<EmailSyncJob>(
    // Not 'email-sync': bull 4 stores its keys differently from the 1.x we
    // used before, so it can't share a name with the old queue.
    'gmail-sync',
    process.env.REDIS_BULLMQ_URL,
    {
        defaultJobOptions: {
            // A failed sync has to be restarted from the UI. Retrying here
            // would re-run the whole thing.
            attempts: 1,
            removeOnComplete: 100, // Keep last 100 completed jobs
            removeOnFail: 200, // Keep last 200 failed jobs
        },
    },
);

// Job priorities
export const PRIORITY = {
    HIGH: 1,
    NORMAL: 5,
    LOW: 10,
};

// Add job to queue
export async function enqueueSyncJob(
    userId: string,
    syncType: 'full' | 'incremental' | 'suggestions',
    syncJobId: string,
    priority = PRIORITY.NORMAL,
) {
    return emailSyncQueue.add(
        { userId, syncType, syncJobId },
        {
            priority,
            // Same id as the sync_jobs row, so one can be found from the other.
            jobId: syncJobId,
        },
    );
}
