import { db } from './db';

// The session knows the email; every table is keyed by users.id.
export async function getUserId(email: string): Promise<string | undefined> {
    const { rows } = await db.query<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
        [email],
    );
    return rows[0]?.id;
}
