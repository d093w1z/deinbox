import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createJob,
    createUser,
    fakeGmail,
    getHistoryId,
    getJob,
    getMessages,
    httpError,
} from '../../test/helpers';
import { EmailSyncService } from './email-sync.service';

const sync = new EmailSyncService();

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const ids = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: `m${i}` }));

describe('full sync', () => {
    it('stores every message and saves the history checkpoint', async () => {
        const user = await createUser();
        const job = await createJob(user.id);
        fakeGmail({ list: () => ({ data: { messages: ids(7) } }) });

        await sync.performFullSync(user.id, job);

        expect(await getMessages(user.id)).toHaveLength(7);
        expect(await getHistoryId(user.id)).toBe('500');
        expect((await getJob(job)).status).toBe('completed');
    });
});

describe('incremental sync', () => {
    const added = (id: string) => ({ messagesAdded: [{ message: { id } }] });

    it('reads every page of history before moving the checkpoint', async () => {
        const user = await createUser({ historyId: '100' });
        const job = await createJob(user.id, 'incremental_sync');
        const gmail = fakeGmail({
            history: ({ pageToken }) => ({
                data: pageToken
                    ? { history: [added('second')], historyId: '900' }
                    : {
                          history: [added('first')],
                          historyId: '900',
                          nextPageToken: 'next',
                      },
            }),
        });

        await sync.performIncrementalSync(user.id, job);

        expect(gmail.history).toHaveBeenCalledTimes(2);
        expect(
            (await getMessages(user.id)).map((m) => m.gmail_message_id),
        ).toEqual(['first', 'second']);
        expect(await getHistoryId(user.id)).toBe('900');
    });

    it('falls back to a full sync when the history has expired', async () => {
        const user = await createUser({ historyId: '100' });
        const job = await createJob(user.id, 'incremental_sync');
        fakeGmail({
            history: () => {
                throw httpError(404, 'Requested entity was not found.');
            },
            list: () => ({ data: { messages: ids(3) } }),
        });

        await sync.performIncrementalSync(user.id, job);

        expect(await getMessages(user.id)).toHaveLength(3);
        expect(await getHistoryId(user.id)).toBe('500');
        expect(await getJob(job)).toMatchObject({
            status: 'completed',
            job_type: 'full_sync',
        });
    });
});
