import { describe, expect, it } from 'vitest';
import { createUser, insertMessage } from '../../test/helpers';
import { db } from './db';
import { NOT_EXCLUDED, NOT_TRASHED } from './message-row';

describe('cleanup exclusions', () => {
    it('leave excluded senders out, for that user only', async () => {
        const { id } = await createUser();
        const other = await createUser();
        await insertMessage(id, 'kept', { sender: 'a@example.com' });
        await insertMessage(id, 'protected', { sender: 'boss@example.com' });
        await insertMessage(other.id, 'theirs', { sender: 'boss@example.com' });
        await db.query(
            `INSERT INTO cleanup_exclusions (user_id, sender_email) VALUES ($1, 'boss@example.com')`,
            [id],
        );

        const ids = async (userId: string) =>
            (
                await db.query<{ id: string }>(
                    `SELECT gmail_message_id AS id FROM email_messages
                     WHERE user_id = $1 AND ${NOT_TRASHED} AND ${NOT_EXCLUDED}
                     ORDER BY 1`,
                    [userId],
                )
            ).rows.map((r) => r.id);

        expect(await ids(id)).toEqual(['kept']);
        expect(await ids(other.id)).toEqual(['theirs']);
    });
});
