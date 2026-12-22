import type { Session } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { getServerSession } from 'next-auth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createUser } from '../../test/helpers';
import { authOptions } from './auth';
import { db } from './db';
import { getGmailService } from './gmail';

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));

describe('session', () => {
    it('never carries the Google tokens to the browser', async () => {
        const session = await authOptions.callbacks!.session!({
            session: { user: {}, expires: '' } as Session,
            token: {
                sub: '1',
                accessToken: 'access-secret',
                refreshToken: 'refresh-secret',
            } as JWT,
        } as never);

        expect(JSON.stringify(session)).not.toContain('secret');
    });

    it('lets the server use the stored token', async () => {
        const { id } = await createUser();
        const { rows } = await db.query<{ email: string }>(
            'SELECT email FROM users WHERE id = $1',
            [id],
        );
        vi.mocked(getServerSession).mockResolvedValue({
            user: { email: rows[0].email },
        });

        await expect(getGmailService()).resolves.toBeDefined();
    });
});

describe('token refresh', () => {
    afterEach(() => vi.unstubAllGlobals());

    const refresh = async (googleError: string) => {
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValue(
                    Response.json({ error: googleError }, { status: 400 }),
                ),
        );
        const token = { refreshToken: 'x', accessTokenExpires: 0 } as JWT;
        return authOptions.callbacks!.jwt!({ token, account: null } as never);
    };

    it('asks for a new sign-in only when Google rejects the grant', async () => {
        expect((await refresh('invalid_grant')).error).toBe(
            'RefreshAccessTokenError',
        );
        expect(
            (await refresh('temporarily_unavailable')).error,
        ).toBeUndefined();
    });
});
