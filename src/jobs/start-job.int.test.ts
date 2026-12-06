import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { createJob, createUser, getJob } from '../../test/helpers';
import { db } from '@/lib/db';
import { emailSyncQueue, enqueueSyncJob, PRIORITY } from './email-sync.queue';
import { startJob } from './start-job';

afterEach(() => vi.restoreAllMocks());
afterAll(() => emailSyncQueue.close());

const start = (userId: string) => startJob(userId, 'full', PRIORITY.HIGH);

const backdate = (jobId: string) =>
    db.query(
        `UPDATE sync_jobs SET created_at = NOW() - INTERVAL '5 hours'
         WHERE id = $1`,
        [jobId],
    );

describe('startJob', () => {
    it('allows one job at a time', async () => {
        const user = await createUser();
        const results = await Promise.all([start(user.id), start(user.id)]);
        expect(results.filter(Boolean)).toHaveLength(1);
    });

    it('replaces a job the queue has lost', async () => {
        const user = await createUser();
        const lost = await createJob(user.id);
        await backdate(lost);

        expect(await start(user.id)).toBeTruthy();
        expect((await getJob(lost)).status).toBe('failed');
    });

    it('leaves a long job alone while it is still queued', async () => {
        const user = await createUser();
        const running = await createJob(user.id);
        await enqueueSyncJob(user.id, 'full', running);
        await backdate(running);

        expect(await start(user.id)).toBeNull();
        expect((await getJob(running)).status).toBe('pending');
    });

    it('does not block the user when queueing fails', async () => {
        const user = await createUser();
        vi.spyOn(emailSyncQueue, 'add').mockRejectedValueOnce(
            new Error('redis is down'),
        );

        await expect(start(user.id)).rejects.toThrow('redis is down');
        expect(await start(user.id)).toBeTruthy();
    });
});
