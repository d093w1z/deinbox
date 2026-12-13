import { createClient } from 'redis';
import { describe, expect, it, vi } from 'vitest';
import { getCacheService, userCacheKey } from './redis';

const cache = getCacheService();

async function waitUntilCaching() {
    await vi.waitFor(
        async () => {
            await cache.set('probe', 1);
            expect(await cache.get('probe')).toBe(1);
        },
        { timeout: 5000 },
    );
}

describe('cache', () => {
    it('comes back after losing the connection', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await waitUntilCaching();

        const admin = await createClient({
            url: process.env.REDIS_URL,
        }).connect();
        await admin.sendCommand(['CLIENT', 'KILL', 'TYPE', 'normal']);
        admin.destroy();

        await waitUntilCaching();
    });

    it("only clears the given user's keys", async () => {
        await waitUntilCaching();
        const bob = userCacheKey('bob@example.com', 'analytics', 'senders');
        const abob = userCacheKey('abob@example.com', 'analytics', 'senders');
        await cache.set(bob, 1);
        await cache.set(abob, 1);

        await cache.invalidateUserCache('bob@example.com');

        expect(await cache.get(bob)).toBeNull();
        expect(await cache.get(abob)).toBe(1);
    });
});
