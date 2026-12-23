import type { RedisClientType } from 'redis';
import { createClient } from 'redis';

if (!process.env.REDIS_URL) {
    throw new Error('REDIS_URL is not set in environment variables.');
}

let client: RedisClientType | null = null;

function getRedis(): RedisClientType {
    if (client) return client;

    client = createClient({
        url: process.env.REDIS_URL,
        socket: {
            connectTimeout: 2000, // Fail fast
            reconnectStrategy: (retries) => Math.min(2 ** retries * 100, 30000),
        },
    });

    // The client reconnects by itself and emits an error per attempt, so
    // only log the first one of each outage.
    let down = false;
    client.on('error', (err) => {
        if (!down) console.error('Redis unavailable, caching is off:', err);
        down = true;
    });
    client.on('ready', () => {
        console.log('Redis connected');
        down = false;
    });
    client.connect().catch(() => {}); // Reported by the error handler

    return client;
}

// Everything cached for a user lives under this prefix, which is what
// invalidateUserCache clears.
export function userCacheKey(email: string, ...parts: string[]): string {
    return ['user', email, ...parts].join(':');
}

export function getCacheService() {
    const redis = getRedis();

    return {
        async get<T>(key: string): Promise<T | null> {
            if (!redis.isReady) return null;

            try {
                const data = await redis.get(key);
                return data ? (JSON.parse(data) as T) : null;
            } catch (err) {
                console.error('Redis GET error:', err);
                return null;
            }
        },

        async set(
            key: string,
            data: unknown,
            ttlSeconds = 3600,
        ): Promise<void> {
            if (!redis.isReady) return;

            try {
                await redis.setEx(key, ttlSeconds, JSON.stringify(data));
            } catch (err) {
                console.error('Redis SET error:', err);
            }
        },

        async del(key: string): Promise<void> {
            if (!redis.isReady) return;

            try {
                await redis.del(key);
            } catch (err) {
                console.error('Redis DEL error:', err);
            }
        },

        // Counts a hit in a window that expires by itself. Null when Redis
        // is down, so callers can let the request through.
        async countHit(key: string, windowSeconds: number) {
            if (!redis.isReady) return null;

            try {
                const [count] = await redis
                    .multi()
                    .incr(key)
                    .expire(key, windowSeconds, 'NX')
                    .exec();
                return Number(count);
            } catch (err) {
                console.error('Redis INCR error:', err);
                return null;
            }
        },

        async invalidateUserCache(email: string): Promise<void> {
            if (!redis.isReady) return;

            try {
                const escaped = email.replace(/[*?[\]\\]/g, '\\$&');
                const pattern = userCacheKey(escaped, '*');
                let cursor = '0';

                do {
                    const result = await redis.scan(cursor, {
                        MATCH: pattern,
                        COUNT: 100,
                    });
                    cursor = String(result.cursor);

                    if (result.keys.length > 0) {
                        await redis.del(result.keys);
                    }
                } while (cursor !== '0');
            } catch (err) {
                console.error('Redis invalidateUserCache error:', err);
            }
        },
    };
}
