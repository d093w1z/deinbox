import { db } from '@/lib/db';

// Thrown when a job was cancelled (or given up on) while it was running.
// Its status is already final, so callers must not overwrite it.
export class SyncCancelledError extends Error {}

// Shared progress-tracking helper for anything that runs as a background
// job against the sync_jobs table (email sync, suggestions generation).
export async function updateJobStatus(
    jobId: string,
    status: 'processing' | 'completed' | 'failed',
    progress: number,
    processedItems?: number,
    errorMessage?: string,
): Promise<void> {
    let result;
    if (status === 'completed') {
        result = await db.query(
            `UPDATE sync_jobs
             SET status = $1, progress = $2,
                 processed_items = COALESCE($3, processed_items),
                 completed_at = NOW()
             WHERE id = $4 AND status IN ('pending', 'processing')`,
            [status, progress, processedItems ?? null, jobId],
        );
    } else if (status === 'failed') {
        result = await db.query(
            `UPDATE sync_jobs
             SET status = $1, progress = $2, error_message = $3,
                 completed_at = NOW()
             WHERE id = $4 AND status IN ('pending', 'processing')`,
            [status, progress, errorMessage, jobId],
        );
    } else {
        result = await db.query(
            `UPDATE sync_jobs
             SET status = $1, progress = $2, processed_items = $3,
                 started_at = COALESCE(started_at, NOW())
             WHERE id = $4 AND status IN ('pending', 'processing')`,
            [status, progress, processedItems ?? 0, jobId],
        );
    }

    // The status check has to be part of the update: a separate read
    // beforehand would miss a cancel that lands in between.
    if (result.rowCount === 0 && status !== 'failed') {
        throw new SyncCancelledError('Job is no longer active');
    }
}
