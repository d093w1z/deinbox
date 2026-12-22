import type { gmail_v1 } from 'googleapis';
import { google } from 'googleapis';
import { getServerSession } from 'next-auth';

import { AppError } from './app-error';
import { authOptions } from './auth';
import { db } from './db';
import { decrypt } from './encryption';
import { getCacheService, userCacheKey } from './redis';
import type { UnsubscribeInfo } from '@/types/UnsubscribeInfo';
import { mapGmailError } from './gmail-error';
import { parseUnsubscribeHeaders } from './unsubscribe';

// Gmail's batchModify caps a single call at 1000 message ids.
const BATCH_LIMIT = 1000;

function chunkForBatch<T>(items: T[]): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += BATCH_LIMIT) {
        chunks.push(items.slice(i, i + BATCH_LIMIT));
    }
    return chunks;
}

class GmailService {
    private gmail: gmail_v1.Gmail;
    private auth: InstanceType<typeof google.auth.OAuth2>;
    private cache = getCacheService();
    private userId: string;

    constructor(accessToken: string, userId: string) {
        this.auth = new google.auth.OAuth2();
        this.auth.setCredentials({ access_token: accessToken });
        // GMAIL_API_URL points the end-to-end tests at a fake Gmail.
        const rootUrl = process.env.GMAIL_API_URL;
        this.gmail = google.gmail({
            version: 'v1',
            auth: this.auth,
            ...(rootUrl && { rootUrl }),
        });
        this.userId = userId;
    }

    get client(): gmail_v1.Gmail {
        return this.gmail;
    }

    // Swaps in a freshly-refreshed access token. Callers keep using the
    // same GmailService/client instance — its underlying OAuth2Client is
    // mutated in place, so every subsequent request (including ones
    // already in flight when this is called) picks up the new token.
    updateAccessToken(accessToken: string): void {
        this.auth.setCredentials({ access_token: accessToken });
    }

    private getCacheKey(prefix: string, ...parts: string[]): string {
        return userCacheKey(this.userId, 'gmail', prefix, ...parts);
    }

    // Our OAuth scope is gmail.modify, not the full-account
    // https://mail.google.com/ scope, so we can't call messages.delete
    // (permanent delete) — batchModify into TRASH is the closest
    // equivalent, and it has the added benefit of being undoable via
    // undeleteMessages. batchModify caps out at 1000 ids per call, so
    // larger selections are chunked.
    async deleteMessages(messageIds: string[]): Promise<void> {
        try {
            for (const chunk of chunkForBatch(messageIds)) {
                await this.gmail.users.messages.batchModify({
                    userId: 'me',
                    requestBody: {
                        ids: chunk,
                        addLabelIds: ['TRASH'],
                        removeLabelIds: ['INBOX'],
                    },
                });
            }

            await this.invalidateMessageCaches();
        } catch (error) {
            console.error('Error deleting messages:', error);

            mapGmailError(error);
        }
    }

    async undeleteMessages(messageIds: string[]): Promise<void> {
        try {
            for (const chunk of chunkForBatch(messageIds)) {
                await this.gmail.users.messages.batchModify({
                    userId: 'me',
                    requestBody: {
                        ids: chunk,
                        addLabelIds: ['INBOX'],
                        removeLabelIds: ['TRASH'],
                    },
                });
            }

            await this.invalidateMessageCaches();
        } catch (error) {
            console.error('Error restoring messages:', error);
            mapGmailError(error);
        }
    }

    // Takes messages out of Trash without also moving them to the inbox.
    async untrashMessages(messageIds: string[]): Promise<void> {
        try {
            for (const chunk of chunkForBatch(messageIds)) {
                await this.gmail.users.messages.batchModify({
                    userId: 'me',
                    requestBody: { ids: chunk, removeLabelIds: ['TRASH'] },
                });
            }

            await this.invalidateMessageCaches();
        } catch (error) {
            console.error('Error restoring messages:', error);
            mapGmailError(error);
        }
    }

    async archiveMessages(messageIds: string[]): Promise<void> {
        try {
            for (const chunk of chunkForBatch(messageIds)) {
                await this.gmail.users.messages.batchModify({
                    userId: 'me',
                    requestBody: { ids: chunk, removeLabelIds: ['INBOX'] },
                });
            }

            await this.invalidateMessageCaches();
        } catch (error) {
            console.error('Error archiving messages:', error);
            mapGmailError(error);
        }
    }

    async unarchiveMessages(messageIds: string[]): Promise<void> {
        try {
            for (const chunk of chunkForBatch(messageIds)) {
                await this.gmail.users.messages.batchModify({
                    userId: 'me',
                    requestBody: { ids: chunk, addLabelIds: ['INBOX'] },
                });
            }

            await this.invalidateMessageCaches();
        } catch (error) {
            console.error('Error unarchiving messages:', error);
            mapGmailError(error);
        }
    }

    async markMessagesRead(messageIds: string[], read: boolean): Promise<void> {
        try {
            for (const chunk of chunkForBatch(messageIds)) {
                await this.gmail.users.messages.batchModify({
                    userId: 'me',
                    requestBody: read
                        ? { ids: chunk, removeLabelIds: ['UNREAD'] }
                        : { ids: chunk, addLabelIds: ['UNREAD'] },
                });
            }

            await this.invalidateMessageCaches();
        } catch (error) {
            console.error('Error marking messages:', error);
            mapGmailError(error);
        }
    }

    async getUnsubscribeInfo(): Promise<UnsubscribeInfo[]> {
        const cacheKey = this.getCacheKey('unsubscribe');

        try {
            // Try to get from cache
            const cached = await this.cache.get<UnsubscribeInfo[]>(cacheKey);
            if (cached) {
                return cached;
            }

            // List-Unsubscribe is only on the full message, so list the ids
            // and then fetch each one in parallel.
            const listResponse = await this.gmail.users.messages.list({
                userId: 'me',
                q: 'category:promotions',
            });
            const messageIds = listResponse.data.messages ?? [];

            const fullMessages = await Promise.all(
                messageIds.map((m) =>
                    this.gmail.users.messages.get({
                        userId: 'me',
                        id: m.id!,
                        format: 'full',
                    }),
                ),
            );

            const unsubscribeInfo: UnsubscribeInfo[] = [];

            for (const fullMessage of fullMessages) {
                const headers = fullMessage.data.payload?.headers || [];
                const { unsubscribeUrl, unsubscribeEmail, oneClick } =
                    parseUnsubscribeHeaders(headers);

                if (unsubscribeUrl || unsubscribeEmail) {
                    const fromHeader = headers.find(
                        (h) => h.name?.toLowerCase() === 'from',
                    );

                    unsubscribeInfo.push({
                        messageId: fullMessage.data.id!,
                        unsubscribeUrl,
                        unsubscribeEmail,
                        oneClick,
                        sender: this.extractEmail(fromHeader?.value ?? ''),
                    });
                }
            }

            // Cache for 1 hour
            await this.cache.set(cacheKey, unsubscribeInfo, 3600);

            return unsubscribeInfo;
        } catch (error) {
            console.error('Error getting unsubscribe info:', error);
            mapGmailError(error);
        }
    }

    async getOneClickUnsubscribeUrl(
        messageId: string,
    ): Promise<string | undefined> {
        try {
            const { data } = await this.gmail.users.messages.get({
                userId: 'me',
                id: messageId,
                format: 'metadata',
                metadataHeaders: ['List-Unsubscribe', 'List-Unsubscribe-Post'],
            });
            const { unsubscribeUrl, oneClick } = parseUnsubscribeHeaders(
                data.payload?.headers ?? [],
            );
            return oneClick ? unsubscribeUrl : undefined;
        } catch (error) {
            mapGmailError(error);
        }
    }

    private async invalidateMessageCaches(): Promise<void> {
        await this.cache.invalidateUserCache(this.userId);
    }

    private extractEmail(emailString: string): string {
        const match = emailString.match(/<(.+)>/);
        return match ? match[1] : emailString;
    }
}

export async function getGmailService() {
    const session = await getServerSession(authOptions);

    const email = session?.user?.email;
    if (!email || session.error) {
        throw new AppError('TOKEN_EXPIRED', 'Please sign in again', 401);
    }

    // The token stays server-side: sign-in and every refresh (including the
    // one getServerSession may just have done) write it to the users row.
    const { rows } = await db.query<{ access_token_encrypted: string | null }>(
        'SELECT access_token_encrypted FROM users WHERE email = $1',
        [email],
    );
    const encrypted = rows[0]?.access_token_encrypted;
    if (!encrypted) {
        throw new AppError('TOKEN_EXPIRED', 'Please sign in again', 401);
    }

    return new GmailService(decrypt(encrypted), email);
}

export { GmailService };
