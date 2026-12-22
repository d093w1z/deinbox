// services/email-sync.service.ts
import type { gmail_v1 } from 'googleapis';

import { GmailService } from '../lib/gmail';
import { db } from '@/lib/db';
import { decrypt, encrypt } from '@/lib/encryption';
import { NOT_TRASHED } from '@/lib/message-row';
import { refreshGoogleAccessToken } from '@/lib/google-oauth';
import { SyncCancelledError, updateJobStatus } from '@/lib/sync-job';

function httpStatus(error: unknown): number | undefined {
    const err = error as { code?: number | string; status?: number };
    const status = Number(err?.status ?? err?.code);
    return Number.isNaN(status) ? undefined : status;
}

function isRateLimitError(error: unknown): boolean {
    const status = httpStatus(error);
    if (status === 429) return true;
    const { message } = error as { message?: string };
    return status === 403 && /quota|rate limit/i.test(message ?? '');
}

// Transient, non-Gmail-specific network failures (DNS blips, connection
// resets/timeouts). Unlike a real API error, the request never reached
// Gmail at all, so retrying once the network recovers is almost always
// enough — a brief internet drop shouldn't fail the whole sync.
const TRANSIENT_NETWORK_ERROR_CODES = new Set([
    'EAI_AGAIN',
    'ENOTFOUND',
    'ECONNRESET',
    'ECONNREFUSED',
    'ETIMEDOUT',
    'ENETUNREACH',
    'EHOSTUNREACH',
    'EPIPE',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_SOCKET',
]);

function isTransientNetworkError(error: unknown): boolean {
    const err = error as { code?: string } | undefined;
    return !!err?.code && TRANSIENT_NETWORK_ERROR_CODES.has(err.code);
}

// Thrown when a mid-sync token refresh itself fails (e.g. the refresh
// token was revoked). Unlike a single message failing to fetch, this
// means every remaining request will fail the same way, so it's treated
// as fatal for the whole sync rather than a per-message failure.
class TokenRefreshFailedError extends Error {}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function summarizeError(error: unknown): string {
    const err = error as { code?: number; message?: string } | undefined;
    if (err?.code || err?.message) {
        return `[${err.code ?? '?'}] ${err.message ?? String(error)}`;
    }
    return String(error);
}

interface SyncUser {
    access_token_encrypted: string;
    refresh_token_encrypted: string | null;
    history_id: string | null;
}

// Leaves out the message bodies, which we don't store. Filenames are how we
// tell whether there are attachments.
const MESSAGE_FIELDS =
    'id,threadId,labelIds,snippet,sizeEstimate,internalDate,payload(headers,parts/filename)';

// Everything needed to talk to Gmail for one job. The worker runs several
// jobs at once, so none of this can live on the service itself.
interface SyncContext {
    userId: string;
    gmail: GmailService;
    refreshTokenEncrypted: string | null;
    refreshing: Promise<void> | null;
}

function createContext(userId: string, user: SyncUser): SyncContext {
    return {
        userId,
        gmail: new GmailService(decrypt(user.access_token_encrypted), userId),
        refreshTokenEncrypted: user.refresh_token_encrypted,
        refreshing: null,
    };
}

export class EmailSyncService {
    private concurrency = 15; // Parallel API requests
    private progressIntervalMs = 1000;
    // Backing off adds up to about a minute, as Gmail's quota is per minute.
    private maxRetries = 6;

    // Several in-flight requests can hit a 401 around the same time, but
    // only one refresh should go out.
    private refreshToken(ctx: SyncContext): Promise<void> {
        ctx.refreshing ??= (async () => {
            try {
                if (!ctx.refreshTokenEncrypted) {
                    throw new Error('no refresh token is stored for this user');
                }
                const refreshed = await refreshGoogleAccessToken(
                    decrypt(ctx.refreshTokenEncrypted),
                );
                await db.query(
                    'UPDATE users SET access_token_encrypted = $1 WHERE id = $2',
                    [encrypt(refreshed.accessToken), ctx.userId],
                );
                ctx.gmail.updateAccessToken(refreshed.accessToken);
            } catch (error) {
                throw new TokenRefreshFailedError(
                    `Failed to refresh access token: ${summarizeError(error)}`,
                );
            } finally {
                ctx.refreshing = null;
            }
        })();
        return ctx.refreshing;
    }

    // Every Gmail call in a sync goes through here: refreshes an expired
    // token once, and backs off on rate limits and network blips.
    private async request<T>(
        ctx: SyncContext,
        send: (client: gmail_v1.Gmail) => Promise<{ data: T }>,
    ): Promise<T> {
        let refreshed = false;
        for (let attempt = 0; ; ) {
            try {
                return (await send(ctx.gmail.client)).data;
            } catch (error) {
                if (httpStatus(error) === 401 && !refreshed) {
                    refreshed = true;
                    console.warn('[sync] access token expired, refreshing');
                    await this.refreshToken(ctx);
                    continue;
                }
                if (
                    attempt >= this.maxRetries ||
                    (!isRateLimitError(error) &&
                        !isTransientNetworkError(error))
                ) {
                    throw error;
                }
                // Jitter, so parallel requests don't all come back at once.
                const delayMs = Math.round(
                    1000 * 2 ** attempt * (0.75 + Math.random() / 2),
                );
                attempt++;
                console.warn(
                    `[sync] ${summarizeError(error)}, retrying in ${delayMs}ms (attempt ${attempt}/${this.maxRetries})`,
                );
                await sleep(delayMs);
            }
        }
    }

    // Cooperative cancellation: /api/sync/cancel flips sync_jobs.status to
    // 'cancelled' out-of-band, and the running sync polls for that between
    // batches of work rather than being killed. This keeps a cancel
    // request responsive (checked every ~5 messages, not just between
    // whole 500-message chunks) without needing any cross-process signaling.
    private async checkCancelled(jobId: string): Promise<void> {
        const result = await db.query<{ status: string }>(
            'SELECT status FROM sync_jobs WHERE id = $1',
            [jobId],
        );
        if (result.rows[0]?.status === 'cancelled') {
            throw new SyncCancelledError('Sync cancelled by user');
        }
    }

    async performFullSync(userId: string, jobId: string): Promise<void> {
        let statusAlreadyFinalized = false;
        try {
            const user = await db.query<SyncUser>(
                'SELECT * FROM users WHERE id = $1',
                [userId],
            );

            if (!user.rows[0]) {
                throw new Error('User not found');
            }

            const ctx = createContext(userId, user.rows[0]);

            // Bail out before ever touching status if the job was
            // cancelled while still queued — otherwise this write would
            // clobber 'cancelled' back to 'processing'.
            await this.checkCancelled(jobId);

            // Update job status
            await updateJobStatus(jobId, 'processing', 0, 0);

            // Get total count first
            const profile = await this.request(ctx, (client) =>
                client.users.getProfile({ userId: 'me' }),
            );
            const totalMessages = profile.messagesTotal || 0;
            // Checkpoint captured *before* listing/fetching begins, so the
            // next incremental sync's history.list call also picks up any
            // changes that happened during this (potentially hour-long)
            // full sync — not just changes after it finished.
            const startHistoryId = profile.historyId ?? null;

            await db.query(
                'UPDATE sync_jobs SET total_items = $1 WHERE id = $2',
                [totalMessages, jobId],
            );

            let pageToken: string | undefined;
            let processedCount = 0;
            const messageIds: string[] = [];

            // Step 1: Fetch all message IDs (fast)
            do {
                await this.checkCancelled(jobId);

                const page = await this.request(ctx, (client) =>
                    client.users.messages.list({
                        userId: 'me',
                        maxResults: 500,
                        pageToken,
                    }),
                );

                if (page.messages) {
                    messageIds.push(...page.messages.map((m) => m.id!));
                }

                pageToken = page.nextPageToken || undefined;

                processedCount += page.messages?.length || 0;
                await updateJobStatus(
                    jobId,
                    'processing',
                    Math.floor((processedCount / totalMessages) * 50), // First 50%
                    processedCount,
                );
            } while (pageToken);

            // The profile's messagesTotal is an estimate that can drift
            // from the actual paginated count by the time listing
            // finishes. Reconcile total_items to the real count so
            // "processed of total" never overshoots for the rest of the
            // job.
            await db.query(
                'UPDATE sync_jobs SET total_items = $1 WHERE id = $2',
                [messageIds.length, jobId],
            );

            // Step 2: Fetch message details
            const { succeeded, failed } = await this.fetchAndStoreAll(
                ctx,
                messageIds,
                jobId,
            );

            // Anything we have that Gmail didn't list is gone. The listing
            // leaves out trash and spam, so those don't count.
            if (messageIds.length > 0) {
                await db.query(
                    `DELETE FROM email_messages
                     WHERE user_id = $1 AND gmail_message_id <> ALL($2)
                       AND ${NOT_TRASHED}`,
                    [userId, messageIds],
                );
            }

            // Step 3: Compute sender statistics
            await this.computeSenderStats(userId);

            if (failed > 0) {
                // Some messages never made it into Postgres (e.g. a token
                // refresh failure partway through, or requests that
                // exhausted their retries). Reflect that honestly instead
                // of marking the sync 'completed' — a caller checking
                // the job needs to know the data is incomplete.
                statusAlreadyFinalized = true;
                const progress =
                    messageIds.length > 0
                        ? Math.floor((succeeded / messageIds.length) * 100)
                        : 0;
                const message = `${failed} of ${messageIds.length} messages failed to sync`;

                await db.query(
                    'UPDATE users SET last_sync_at = NOW(), total_emails = $1, history_id = COALESCE($2, history_id) WHERE id = $3',
                    [succeeded, startHistoryId, userId],
                );
                await updateJobStatus(
                    jobId,
                    'failed',
                    progress,
                    succeeded,
                    message,
                );
                throw new Error(message);
            }

            // Update user sync status. The message *listing* completed
            // successfully by this point regardless of the failed count
            // above, so history_id is always safe to persist here — it
            // lets the next sync go incremental instead of re-listing and
            // re-fetching everything from scratch again.
            await db.query(
                'UPDATE users SET last_sync_at = NOW(), total_emails = $1, history_id = COALESCE($2, history_id) WHERE id = $3',
                [messageIds.length, startHistoryId, userId],
            );

            await updateJobStatus(jobId, 'completed', 100, messageIds.length);
        } catch (error) {
            if (error instanceof SyncCancelledError) {
                // sync_jobs/users were already set to 'cancelled' by the
                // API route that requested it — nothing left to reconcile
                // here, just stop and let the worker discard the job.
                console.log(`[sync ${jobId}] cancelled by user`);
                throw error;
            }
            console.error(
                `[sync ${jobId}] full sync failed for user ${userId}: ${summarizeError(error)}`,
            );
            if (!statusAlreadyFinalized) {
                await updateJobStatus(
                    jobId,
                    'failed',
                    0,
                    undefined,
                    (error as Error).message,
                );
            }
            throw error;
        }
    }

    async performIncrementalSync(userId: string, jobId: string): Promise<void> {
        let statusAlreadyFinalized = false;
        try {
            const user = await db.query<SyncUser>(
                'SELECT * FROM users WHERE id = $1',
                [userId],
            );

            if (!user.rows[0] || !user.rows[0].history_id) {
                // No history ID, perform full sync instead
                return this.performFullSync(userId, jobId);
            }

            const ctx = createContext(userId, user.rows[0]);

            await this.checkCancelled(jobId);

            await updateJobStatus(jobId, 'processing', 0, 0);

            const history = await this.listHistory(
                ctx,
                user.rows[0].history_id,
                jobId,
            );
            if (!history) {
                // Gmail only keeps history for about a week, so after a
                // longer gap there is nothing left to diff against. Not
                // awaited: the full sync does its own error handling.
                console.log(
                    `[sync ${jobId}] history expired, running full sync`,
                );
                await db.query(
                    `UPDATE sync_jobs SET job_type = 'full_sync' WHERE id = $1`,
                    [jobId],
                );
                return this.performFullSync(userId, jobId);
            }

            const { changes, historyId } = history;
            let processedCount = 0;
            let failedMessages = 0;

            await db.query(
                'UPDATE sync_jobs SET total_items = $1 WHERE id = $2',
                [changes.length, jobId],
            );

            // One message often shows up in several history records.
            const fetched = new Set<string>();
            const fetchOnce = async (id: string) => {
                if (fetched.has(id)) return true;
                fetched.add(id);
                return this.fetchAndStoreMessage(ctx, id);
            };

            for (const change of changes) {
                await this.checkCancelled(jobId);

                for (const { message } of change.messagesAdded ?? []) {
                    if (!(await fetchOnce(message!.id!))) failedMessages++;
                }

                for (const { message } of change.messagesDeleted ?? []) {
                    await db.query(
                        'DELETE FROM email_messages WHERE user_id = $1 AND gmail_message_id = $2',
                        [userId, message!.id!],
                    );
                }

                for (const [records, add] of [
                    [change.labelsAdded, true],
                    [change.labelsRemoved, false],
                ] as const) {
                    for (const { message, labelIds } of records ?? []) {
                        const known = await this.applyLabelChange(
                            userId,
                            message!.id!,
                            labelIds ?? [],
                            add,
                        );
                        // E.g. restored from Trash, which full syncs skip.
                        if (!known && !(await fetchOnce(message!.id!))) {
                            failedMessages++;
                        }
                    }
                }

                processedCount++;
                await updateJobStatus(
                    jobId,
                    'processing',
                    Math.floor((processedCount / changes.length) * 100),
                    processedCount,
                );
            }

            await this.computeSenderStats(userId);

            if (failedMessages > 0) {
                // Deliberately don't advance history_id here: leaving it
                // pointing at the same spot means the next incremental
                // sync re-walks these same changes (idempotent thanks to
                // the ON CONFLICT upsert) and gets another chance to fetch
                // the messages that failed this time.
                statusAlreadyFinalized = true;
                const message = `${failedMessages} of ${changes.length} changes failed to sync`;
                await updateJobStatus(
                    jobId,
                    'failed',
                    100,
                    changes.length,
                    message,
                );
                throw new Error(message);
            }

            // Update history ID
            await db.query(
                'UPDATE users SET history_id = $1, last_sync_at = NOW() WHERE id = $2',
                [historyId, userId],
            );

            await updateJobStatus(jobId, 'completed', 100, changes.length);
        } catch (error) {
            if (error instanceof SyncCancelledError) {
                console.log(`[sync ${jobId}] cancelled by user`);
                throw error;
            }
            console.error(
                `[sync ${jobId}] incremental sync failed for user ${userId}: ${summarizeError(error)}`,
            );
            if (!statusAlreadyFinalized) {
                await updateJobStatus(
                    jobId,
                    'failed',
                    0,
                    undefined,
                    (error as Error).message,
                );
            }
            throw error;
        }
    }

    // Returns null when the checkpoint is too old for Gmail to diff from.
    private async listHistory(
        ctx: SyncContext,
        startHistoryId: string,
        jobId: string,
    ): Promise<{
        changes: gmail_v1.Schema$History[];
        historyId: string;
    } | null> {
        const changes: gmail_v1.Schema$History[] = [];
        let historyId = startHistoryId;
        let pageToken: string | undefined;

        do {
            await this.checkCancelled(jobId);
            try {
                const data: gmail_v1.Schema$ListHistoryResponse =
                    await this.request(ctx, (client) =>
                        client.users.history.list({
                            userId: 'me',
                            startHistoryId,
                            maxResults: 500,
                            pageToken,
                            historyTypes: [
                                'messageAdded',
                                'messageDeleted',
                                'labelAdded',
                                'labelRemoved',
                            ],
                        }),
                    );
                changes.push(...(data.history ?? []));
                historyId = data.historyId ?? historyId;
                pageToken = data.nextPageToken ?? undefined;
            } catch (error) {
                if (httpStatus(error) === 404) return null;
                throw error;
            }
        } while (pageToken);

        return { changes, historyId };
    }

    private async fetchAndStoreAll(
        ctx: SyncContext,
        messageIds: string[],
        jobId: string,
    ): Promise<{ succeeded: number; failed: number }> {
        const total = messageIds.length;
        console.log(
            `[sync ${jobId}] fetching ${total} messages (concurrency=${this.concurrency})`,
        );

        let processed = 0;
        let lastReport = Date.now();
        // Also how a cancelled job gets noticed: the update throws.
        const report = () =>
            updateJobStatus(
                jobId,
                'processing',
                50 + Math.floor((processed / total) * 40), // 50-90%
                processed,
            );

        let failed = await this.fetchPool(ctx, messageIds, async () => {
            processed++;
            if (processed % 500 === 0) {
                console.log(`[sync ${jobId}] progress ${processed}/${total}`);
            }
            if (Date.now() - lastReport >= this.progressIntervalMs) {
                lastReport = Date.now();
                await report();
            }
        });
        if (total > 0) await report();

        if (failed.length > 0) {
            // Later syncs only look at changes, so this is the last chance
            // to pick these up.
            console.log(`[sync ${jobId}] retrying ${failed.length} messages`);
            failed = await this.fetchPool(ctx, failed, () =>
                this.checkCancelled(jobId),
            );
        }

        console.log(
            `[sync ${jobId}] fetch complete: ${total - failed.length} succeeded, ${failed.length} failed of ${total}`,
        );
        return { succeeded: total - failed.length, failed: failed.length };
    }

    // Keeps `concurrency` requests going at all times, rather than waiting
    // for the slowest of each group. Returns the ids that failed.
    private async fetchPool(
        ctx: SyncContext,
        messageIds: string[],
        onDone: () => Promise<void>,
    ): Promise<string[]> {
        const failed: string[] = [];
        const queue = messageIds.values();
        let stopped = false;

        const run = async () => {
            for (const id of queue) {
                if (stopped) return;
                try {
                    if (!(await this.fetchAndStoreMessage(ctx, id))) {
                        failed.push(id);
                    }
                    await onDone();
                } catch (error) {
                    stopped = true;
                    throw error;
                }
            }
        };

        // Let requests already under way finish before reporting an error.
        const results = await Promise.allSettled(
            Array.from({ length: this.concurrency }, run),
        );
        const error = results.find((r) => r.status === 'rejected');
        if (error) throw error.reason;
        return failed;
    }

    private async fetchAndStoreMessage(
        ctx: SyncContext,
        messageId: string,
    ): Promise<boolean> {
        try {
            const message = await this.request(ctx, (client) =>
                client.users.messages.get({
                    userId: 'me',
                    id: messageId,
                    format: 'full',
                    fields: MESSAGE_FIELDS,
                }),
            );
            const headers = message.payload?.headers || [];

            const getHeader = (name: string) =>
                headers.find(
                    (h) => h.name?.toLowerCase() === name.toLowerCase(),
                )?.value || '';

            const labels = message.labelIds || [];
            let category = 'primary';
            if (labels.includes('CATEGORY_SOCIAL')) category = 'social';
            else if (labels.includes('CATEGORY_PROMOTIONS'))
                category = 'promotions';
            else if (labels.includes('CATEGORY_UPDATES')) category = 'updates';
            else if (labels.includes('CATEGORY_FORUMS')) category = 'forums';

            const sender = getHeader('from');
            const senderEmail = this.extractEmail(sender);
            const senderName = this.extractName(sender);

            // Store message
            await db.query(
                `INSERT INTO email_messages (
                    user_id, gmail_message_id, gmail_thread_id, subject,
                    sender_email, sender_name, recipient_emails, date,
                    snippet, size_bytes, labels, category,
                    is_unread, has_attachment, is_starred, is_important,
                    raw_headers
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
                ON CONFLICT (user_id, gmail_message_id) DO UPDATE SET
                    labels = EXCLUDED.labels,
                    is_unread = EXCLUDED.is_unread,
                    is_starred = EXCLUDED.is_starred,
                    is_important = EXCLUDED.is_important,
                    category = EXCLUDED.category`,
                [
                    ctx.userId,
                    message.id,
                    message.threadId,
                    getHeader('subject'),
                    senderEmail,
                    senderName,
                    [getHeader('to')],
                    new Date(parseInt(message.internalDate!)),
                    message.snippet,
                    message.sizeEstimate,
                    labels,
                    category,
                    labels.includes('UNREAD'),
                    this.hasAttachment(message.payload!),
                    labels.includes('STARRED'),
                    labels.includes('IMPORTANT'),
                    JSON.stringify(this.extractImportantHeaders(headers)),
                ],
            );

            // Store attachments if any
            if (this.hasAttachment(message.payload!)) {
                await this.storeAttachments(ctx.userId, message);
            }
            return true;
        } catch (error) {
            if (error instanceof TokenRefreshFailedError) {
                // Every remaining request will fail the same way — let
                // this propagate out of batchFetchAndStore/the sync loop
                // instead of being counted as a single per-message failure.
                throw error;
            }
            if (httpStatus(error) === 404) {
                // Deleted since we listed it, which is not a failure.
                await db.query(
                    'DELETE FROM email_messages WHERE user_id = $1 AND gmail_message_id = $2',
                    [ctx.userId, messageId],
                );
                return true;
            }
            console.error(
                `Failed to fetch message ${messageId}: ${summarizeError(error)}`,
            );
            // Continue with other messages
            return false;
        }
    }

    async computeSenderStats(userId: string): Promise<void> {
        await db.query(
            `INSERT INTO sender_stats (
                 user_id, sender_email, sender_name, total_emails,
                 unread_count, total_size_bytes, first_email_date,
                 last_email_date, categories
             )
             SELECT $1, sender_email, MAX(sender_name), SUM(total),
                    SUM(unread), SUM(size), MIN(first), MAX(last),
                    jsonb_object_agg(category, total)
             FROM (
                 SELECT sender_email,
                        COALESCE(category, 'primary') AS category,
                        MAX(sender_name) AS sender_name,
                        COUNT(*) AS total,
                        COUNT(*) FILTER (WHERE is_unread) AS unread,
                        COALESCE(SUM(size_bytes), 0) AS size,
                        MIN(date) AS first,
                        MAX(date) AS last
                 FROM email_messages
                 WHERE user_id = $1 AND ${NOT_TRASHED}
                 GROUP BY 1, 2
             ) by_category
             GROUP BY sender_email
             ORDER BY sender_email
             ON CONFLICT (user_id, sender_email) DO UPDATE SET
                 sender_name = EXCLUDED.sender_name,
                 total_emails = EXCLUDED.total_emails,
                 unread_count = EXCLUDED.unread_count,
                 total_size_bytes = EXCLUDED.total_size_bytes,
                 first_email_date = EXCLUDED.first_email_date,
                 last_email_date = EXCLUDED.last_email_date,
                 categories = EXCLUDED.categories,
                 updated_at = NOW()`,
            [userId],
        );

        // Afterwards rather than before, so readers never see an empty table.
        await db.query(
            `DELETE FROM sender_stats s
             WHERE s.user_id = $1 AND NOT EXISTS (
                 SELECT 1 FROM email_messages m
                 WHERE m.user_id = s.user_id
                   AND m.sender_email = s.sender_email
                   AND ${NOT_TRASHED}
             )`,
            [userId],
        );
    }

    private hasAttachment(payload: gmail_v1.Schema$MessagePart): boolean {
        if (payload.parts) {
            return payload.parts.some(
                (part) => part.filename && part.filename.length > 0,
            );
        }
        return false;
    }

    private extractEmail(emailString: string): string {
        const match = emailString.match(/<(.+?)>/);
        return match ? match[1] : emailString;
    }

    private extractName(emailString: string): string {
        const match = emailString.match(/^(.+?)\s*</);
        return match ? match[1].replace(/"/g, '').trim() : '';
    }

    private extractImportantHeaders(
        headers: gmail_v1.Schema$MessagePartHeader[],
    ): Record<string, string> {
        const important = [
            'list-unsubscribe',
            'list-id',
            'x-mailer',
            'message-id',
        ];
        const result: Record<string, string> = {};

        headers.forEach((h) => {
            if (h.name && important.includes(h.name.toLowerCase())) {
                result[h.name] = h.value ?? '';
            }
        });

        return result;
    }

    private async storeAttachments(
        _userId: string,
        _message: gmail_v1.Schema$Message,
    ): Promise<void> {
        // Implementation for storing attachment metadata
    }

    // Returns false if we don't have the message.
    private async applyLabelChange(
        userId: string,
        messageId: string,
        labels: string[],
        add: boolean,
    ): Promise<boolean> {
        const result = await db.query(
            `UPDATE email_messages m
             SET labels = n.labels,
                 is_unread = 'UNREAD' = ANY(n.labels),
                 is_starred = 'STARRED' = ANY(n.labels),
                 is_important = 'IMPORTANT' = ANY(n.labels),
                 category = CASE
                     WHEN 'CATEGORY_SOCIAL' = ANY(n.labels) THEN 'social'
                     WHEN 'CATEGORY_PROMOTIONS' = ANY(n.labels) THEN 'promotions'
                     WHEN 'CATEGORY_UPDATES' = ANY(n.labels) THEN 'updates'
                     WHEN 'CATEGORY_FORUMS' = ANY(n.labels) THEN 'forums'
                     ELSE 'primary'
                 END
             FROM (
                 SELECT id, ARRAY(
                     SELECT unnest(labels) EXCEPT SELECT unnest($3::text[])
                     UNION ALL
                     SELECT unnest($3::text[]) WHERE $4
                 ) AS labels
                 FROM email_messages
                 WHERE user_id = $1 AND gmail_message_id = $2
             ) n
             WHERE m.id = n.id`,
            [userId, messageId, labels, add],
        );
        return result.rowCount !== 0;
    }
}
