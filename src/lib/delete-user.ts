import { db } from './db';
import { decrypt } from './encryption';
import { getCacheService } from './redis';

// Revoking the refresh token also ends the app's access on Google's side.
async function revokeGoogleAccess(encrypted: string): Promise<boolean> {
    try {
        const response = await fetch('https://oauth2.googleapis.com/revoke', {
            method: 'POST',
            body: new URLSearchParams({ token: decrypt(encrypted) }),
        });
        return response.ok;
    } catch (error) {
        console.error('Failed to revoke Google access:', error);
        return false;
    }
}

// Removes everything stored about a user. Every table references users with
// ON DELETE CASCADE, and a running sync stops once its job row is gone.
// Data is deleted even if Google can't be reached; `revoked` says whether
// the user still has to remove access in their Google account.
export async function deleteUser(email: string): Promise<{ revoked: boolean }> {
    const { rows } = await db.query<{ token: string | null }>(
        `SELECT COALESCE(refresh_token_encrypted, access_token_encrypted) AS token
         FROM users WHERE email = $1`,
        [email],
    );
    const token = rows[0]?.token;
    const revoked = token ? await revokeGoogleAccess(token) : false;

    await db.query('DELETE FROM users WHERE email = $1', [email]);
    await getCacheService().invalidateUserCache(email);

    return { revoked };
}
