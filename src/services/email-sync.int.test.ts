import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createJob,
    createUser,
    fakeGmail,
    getHistoryId,
    getJob,
    getMessages,
    gmailMessage,
    httpError,
    insertMessage,
} from '../../test/helpers';
import { db } from '@/lib/db';
import { decrypt } from '@/lib/encryption';
import { SyncCancelledError } from '@/lib/sync-job';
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

    it('drops messages that no longer exist, but keeps the trash', async () => {
        const user = await createUser();
        const job = await createJob(user.id);
        await insertMessage(user.id, 'gone');
        await insertMessage(user.id, 'trashed', { labels: ['TRASH'] });
        fakeGmail({ list: () => ({ data: { messages: ids(1) } }) });

        await sync.performFullSync(user.id, job);

        expect(
            (await getMessages(user.id)).map((m) => m.gmail_message_id),
        ).toEqual(['m0', 'trashed']);
    });

    it('stops when cancelled in the middle of fetching', async () => {
        const user = await createUser();
        const job = await createJob(user.id);
        const gmail = fakeGmail({
            list: () => ({ data: { messages: ids(400) } }),
            get: async ({ id }) => {
                await new Promise((resolve) => setTimeout(resolve, 100));
                if (id === 'm7') {
                    await db.query(
                        `UPDATE sync_jobs SET status = 'cancelled' WHERE id = $1`,
                        [job],
                    );
                }
                return gmailMessage(id);
            },
        });

        await expect(sync.performFullSync(user.id, job)).rejects.toThrow(
            SyncCancelledError,
        );

        expect((await getJob(job)).status).toBe('cancelled');
        expect(gmail.get.mock.calls.length).toBeLessThan(250);
        expect(await getHistoryId(user.id)).toBeNull();
    });

    it('gives failed messages a second try at the end', async () => {
        const user = await createUser();
        const job = await createJob(user.id);
        const failOnce = new Set(['m3']);
        fakeGmail({
            list: () => ({ data: { messages: ids(20) } }),
            get: ({ id }) => {
                if (failOnce.delete(id)) throw httpError(500);
                return gmailMessage(id);
            },
        });

        await sync.performFullSync(user.id, job);

        expect((await getJob(job)).status).toBe('completed');
        expect(await getMessages(user.id)).toHaveLength(20);
    });

    it('treats a message deleted during the sync as gone, not failed', async () => {
        const user = await createUser();
        const job = await createJob(user.id);
        fakeGmail({
            list: () => ({ data: { messages: ids(2) } }),
            get: ({ id }) => {
                if (id === 'm1') throw httpError(404);
                return gmailMessage(id);
            },
        });

        await sync.performFullSync(user.id, job);

        expect((await getJob(job)).status).toBe('completed');
        expect(await getMessages(user.id)).toHaveLength(1);
    });

    it('refreshes an expired token per user, also while listing', async () => {
        const users = await Promise.all([createUser(), createUser()]);
        const jobs = await Promise.all(users.map((u) => createJob(u.id)));
        const refresh = vi
            .spyOn(globalThis, 'fetch')
            .mockImplementation(async (_url, init) => {
                const token = (init?.body as URLSearchParams).get(
                    'refresh_token',
                );
                await new Promise((resolve) => setTimeout(resolve, 50));
                return Response.json({
                    access_token: `new-${token}`,
                    expires_in: 3600,
                });
            });
        const pending = new Set(['first', 'second']);
        fakeGmail({
            list: () => {
                // Fails the first call of each sync.
                const [next] = pending;
                if (next) {
                    pending.delete(next);
                    throw httpError(401);
                }
                return { data: { messages: ids(1) } };
            },
        });

        await Promise.all(
            users.map((u, i) => sync.performFullSync(u.id, jobs[i])),
        );

        expect(refresh).toHaveBeenCalledTimes(2);
        for (const [i, user] of users.entries()) {
            expect((await getJob(jobs[i])).status).toBe('completed');
            const { rows } = await db.query<{ access_token_encrypted: string }>(
                'SELECT access_token_encrypted FROM users WHERE id = $1',
                [user.id],
            );
            expect(decrypt(rows[0].access_token_encrypted)).toBe(
                `new-refresh-${user.email}`,
            );
        }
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

    it('applies label changes made in gmail', async () => {
        const user = await createUser({ historyId: '100' });
        const job = await createJob(user.id, 'incremental_sync');
        await insertMessage(user.id, 'read', {
            labels: ['INBOX', 'UNREAD', 'CATEGORY_SOCIAL'],
            category: 'social',
        });
        await insertMessage(user.id, 'trashed');
        const change = (id: string, ...labelIds: string[]) => [
            { message: { id }, labelIds },
        ];
        const gmail = fakeGmail({
            history: () => ({
                data: {
                    historyId: '900',
                    history: [
                        {
                            labelsRemoved: change(
                                'read',
                                'UNREAD',
                                'CATEGORY_SOCIAL',
                            ),
                        },
                        { labelsAdded: change('read', 'STARRED') },
                        {
                            labelsAdded: change('trashed', 'TRASH'),
                            labelsRemoved: change('trashed', 'INBOX'),
                        },
                        { labelsRemoved: change('restored', 'TRASH') },
                    ],
                },
            }),
        });

        await sync.performIncrementalSync(user.id, job);

        const messages = await getMessages(user.id);
        expect(messages).toMatchObject([
            { gmail_message_id: 'read', category: 'primary' },
            { gmail_message_id: 'restored', labels: ['INBOX'] },
            { gmail_message_id: 'trashed', labels: ['TRASH'] },
        ]);
        expect(messages[0]).toMatchObject({
            is_unread: false,
            is_starred: true,
        });
        expect([...messages[0].labels].sort()).toEqual(['INBOX', 'STARRED']);
        expect(gmail.get).toHaveBeenCalledTimes(1);
    });
});

describe('sender stats', () => {
    const stats = async (userId: string) => {
        await sync.computeSenderStats(userId);
        const { rows } = await db.query(
            `SELECT sender_email, total_emails, unread_count,
                    total_size_bytes, categories
             FROM sender_stats WHERE user_id = $1 ORDER BY sender_email`,
            [userId],
        );
        return rows;
    };

    it('counts look-alike messages separately and ignores trash', async () => {
        const { id } = await createUser();
        const sender = 'a@example.com';
        await insertMessage(id, '1', { sender, category: 'promotions' });
        await insertMessage(id, '2', { sender, category: 'promotions' });
        await insertMessage(id, '3', { sender, labels: ['INBOX', 'UNREAD'] });
        await insertMessage(id, '4', { sender, labels: ['TRASH'] });
        await insertMessage(id, '5', { sender: 'b@example.com' });

        expect(await stats(id)).toMatchObject([
            {
                sender_email: sender,
                total_emails: 3,
                unread_count: 1,
                total_size_bytes: '30',
                categories: { promotions: 2, primary: 1 },
            },
            { sender_email: 'b@example.com' },
        ]);

        await db.query(
            `UPDATE email_messages SET labels = '{TRASH}'
             WHERE user_id = $1 AND sender_email = 'b@example.com'`,
            [id],
        );
        expect(await stats(id)).toHaveLength(1);
    });
});
