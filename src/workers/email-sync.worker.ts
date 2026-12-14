// workers/email-sync.worker.ts
import { emailSyncQueue, PRIORITY } from '../jobs/email-sync.queue';
import { db } from '../lib/db';
import { getCacheService } from '../lib/redis';
import { startJob } from '../jobs/start-job';
import { EmailSyncService } from '../services/email-sync.service';
import { SyncCancelledError, updateJobStatus } from '../lib/sync-job';
import { SuggestionsService } from '../services/suggestions.service';

const syncService = new EmailSyncService();
const suggestionsService = new SuggestionsService();

async function start() {
    // Event listeners
    emailSyncQueue.on('completed', (job) => {
        console.log(`[sync ${job.data.syncJobId}] queue: completed`);
    });

    emailSyncQueue.on('failed', (job, err) => {
        console.error(
            `[sync ${job.data.syncJobId}] queue: failed - ${err.message}`,
        );
        // Usually recorded already, but not if the queue gave up on a job
        // whose worker kept crashing.
        updateJobStatus(
            job.data.syncJobId,
            'failed',
            0,
            undefined,
            err.message,
        ).catch(console.error);
    });

    emailSyncQueue.on('stalled', (job) => {
        console.warn(`Sync job ${job.data.syncJobId} stalled`);
    });

    await emailSyncQueue.isReady();
    console.log('Email sync worker started');

    // Only settles when the queue is closed, so nothing can come after it.
    await emailSyncQueue.process(5, async (job) => {
        const { userId, syncType, syncJobId } = job.data;
        const startedAt = Date.now();

        console.log(
            `[sync ${syncJobId}] starting ${syncType} for user ${userId}`,
        );

        try {
            if (syncType === 'full') {
                await syncService.performFullSync(userId, syncJobId);
            } else if (syncType === 'incremental') {
                await syncService.performIncrementalSync(userId, syncJobId);
            } else {
                await suggestionsService.generate(userId, syncJobId);
            }

            console.log(
                `[sync ${syncJobId}] finished in ${Date.now() - startedAt}ms`,
            );

            if (syncType !== 'suggestions') {
                const { rows } = await db.query<{ email: string }>(
                    'SELECT email FROM users WHERE id = $1',
                    [userId],
                );
                await getCacheService().invalidateUserCache(rows[0].email);
            }

            // A full/incremental sync just changed the data suggestions
            // are based on — regenerate them in the background so they
            // stay current without the user having to remember to.
            if (syncType === 'full' || syncType === 'incremental') {
                try {
                    await startJob(userId, 'suggestions', PRIORITY.LOW);
                } catch (error) {
                    // Non-fatal: the sync itself succeeded.
                    console.warn(
                        `[sync ${syncJobId}] could not queue follow-up suggestions job:`,
                        error instanceof Error ? error.message : error,
                    );
                }
            }

            return { success: true, userId };
        } catch (error) {
            if (error instanceof SyncCancelledError) {
                // Already reflected in sync_jobs/users by /api/sync/cancel
                // — just make sure Bull never retries a job the user
                // deliberately stopped.
                console.log(
                    `[sync ${syncJobId}] cancelled by user after ${Date.now() - startedAt}ms`,
                );
                await job.discard();
                throw error;
            }
            console.error(
                `[sync ${syncJobId}] failed for user ${userId} after ${Date.now() - startedAt}ms:`,
                error instanceof Error ? error.message : error,
            );
            throw error;
        }
    });
}

void start();
