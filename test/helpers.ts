import type { gmail_v1 } from 'googleapis';
import { vi } from 'vitest';
import { db } from '@/lib/db';
import { encrypt } from '@/lib/encryption';
import { GmailService } from '@/lib/gmail';

let counter = 0;

export async function createUser({
    historyId = null,
}: { historyId?: string | null } = {}) {
    const email = `user${++counter}-${process.pid}@example.com`;
    const { rows } = await db.query<{ id: string }>(
        `INSERT INTO users (email, gmail_id, access_token_encrypted,
                            refresh_token_encrypted, history_id)
         VALUES ($1, $1, $2, $3, $4) RETURNING id`,
        [
            email,
            encrypt(`token-${email}`),
            encrypt(`refresh-${email}`),
            historyId,
        ],
    );
    return { id: rows[0].id, email };
}

export async function createJob(userId: string, type = 'full_sync') {
    const { rows } = await db.query<{ id: string }>(
        `INSERT INTO sync_jobs (user_id, job_type) VALUES ($1, $2) RETURNING id`,
        [userId, type],
    );
    return rows[0].id;
}

export async function getJob(id: string) {
    const { rows } = await db.query<{
        status: string;
        job_type: string;
        error_message: string | null;
    }>('SELECT * FROM sync_jobs WHERE id = $1', [id]);
    return rows[0];
}

export async function getHistoryId(userId: string) {
    const { rows } = await db.query<{ history_id: string | null }>(
        'SELECT history_id FROM users WHERE id = $1',
        [userId],
    );
    return rows[0].history_id;
}

export async function insertMessage(
    userId: string,
    id: string,
    {
        labels = ['INBOX'],
        category = 'primary',
        sender = 'sender@example.com',
        size = 10,
    }: {
        labels?: string[];
        category?: string;
        sender?: string;
        size?: number;
    } = {},
) {
    await db.query(
        `INSERT INTO email_messages (user_id, gmail_message_id, gmail_thread_id,
             subject, sender_email, date, size_bytes, labels, category, is_unread)
         VALUES ($1, $2::text, $2::text, $2::text, $3, '2024-01-01', $7, $4, $5, $6)`,
        [userId, id, sender, labels, category, labels.includes('UNREAD'), size],
    );
}

export async function getMessages(userId: string) {
    const { rows } = await db.query<{
        gmail_message_id: string;
        labels: string[];
        category: string;
        is_unread: boolean;
        is_starred: boolean;
    }>(
        `SELECT gmail_message_id, labels, category, is_unread, is_starred
         FROM email_messages WHERE user_id = $1 ORDER BY gmail_message_id`,
        [userId],
    );
    return rows;
}

export function gmailMessage(
    id: string,
    labelIds = ['INBOX'],
): { data: gmail_v1.Schema$Message } {
    return {
        data: {
            id,
            threadId: id,
            labelIds,
            internalDate: '1700000000000',
            sizeEstimate: 10,
            snippet: '',
            payload: {
                headers: [
                    { name: 'From', value: 'Sender <sender@example.com>' },
                ],
            },
        },
    };
}

export function httpError(code: number, message = `HTTP ${code}`) {
    return Object.assign(new Error(message), { code });
}

type Call = (params: Record<string, string>) => unknown;

// Stands in for the googleapis client. Every call gets the request params;
// throw an httpError to simulate a failure.
export function fakeGmail(calls: {
    profile?: Call;
    list?: Call;
    get?: Call;
    history?: Call;
}) {
    const wrap = (call: Call) =>
        vi.fn((params: Record<string, string>) =>
            Promise.resolve().then(() => call(params)),
        );
    const fake = {
        getProfile: wrap(
            calls.profile ??
                (() => ({ data: { messagesTotal: 1, historyId: '500' } })),
        ),
        list: wrap(calls.list ?? (() => ({ data: { messages: [] } }))),
        get: wrap(calls.get ?? (({ id }) => gmailMessage(id))),
        history: wrap(
            calls.history ?? (() => ({ data: { historyId: '500' } })),
        ),
    };
    vi.spyOn(GmailService.prototype, 'client', 'get').mockReturnValue({
        users: {
            getProfile: fake.getProfile,
            messages: { list: fake.list, get: fake.get },
            history: { list: fake.history },
        },
    } as unknown as gmail_v1.Gmail);
    return fake;
}
