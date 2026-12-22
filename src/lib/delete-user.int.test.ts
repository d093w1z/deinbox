import { afterEach, describe, expect, it, vi } from 'vitest';
import { createUser, insertMessage } from '../../test/helpers';
import { db } from './db';
import { deleteUser } from './delete-user';

const count = async (table: string, column: string, id: string) =>
    Number(
        (
            await db.query<{ n: string }>(
                `SELECT count(*) AS n FROM ${table} WHERE ${column} = $1`,
                [id],
            )
        ).rows[0].n,
    );

describe('deleteUser', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('removes the user and their rows even if revoking fails', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
        const { id } = await createUser();
        const other = await createUser();
        await insertMessage(id, 'mine');
        await insertMessage(other.id, 'theirs');
        await db.query(
            `INSERT INTO activity_log (user_id, action, requested, succeeded, failed)
             VALUES ($1, 'archive', 1, 1, 0)`,
            [id],
        );
        await db.query(
            `INSERT INTO cleanup_rules (user_id, name, action, conditions)
             VALUES ($1, 'r', 'archive', '{}')`,
            [id],
        );
        await db.query(
            `INSERT INTO cleanup_exclusions (user_id, sender_email) VALUES ($1, 'x@y.z')`,
            [id],
        );
        const { rows } = await db.query<{ email: string }>(
            'SELECT email FROM users WHERE id = $1',
            [id],
        );

        expect(await deleteUser(rows[0].email)).toEqual({ revoked: false });

        expect(await count('users', 'id', id)).toBe(0);
        expect(await count('email_messages', 'user_id', id)).toBe(0);
        expect(await count('activity_log', 'user_id', id)).toBe(0);
        expect(await count('cleanup_exclusions', 'user_id', id)).toBe(0);
        expect(await count('cleanup_rules', 'user_id', id)).toBe(0);
        expect(await count('email_messages', 'user_id', other.id)).toBe(1);
    });
});
