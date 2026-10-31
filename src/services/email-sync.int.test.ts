import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createJob,
    createUser,
    fakeGmail,
    getHistoryId,
    getJob,
    getMessages,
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
