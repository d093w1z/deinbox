import { getCacheService } from '@/lib/redis';
import { NextResponse } from 'next/server';

// Per user and per route, in fixed one-minute windows. Only routes that call
// Gmail or another site are limited; the rest read Postgres.
export const LIMITS = {
    bulkAction: 30,
    unsubscribeScan: 5,
    unsubscribe: 30,
} as const;

const WINDOW_SECONDS = 60;

// Returns a 429 response once the user is over the limit, otherwise null.
// ponytail: fails open when the cache Redis is down or evicts the counter
// (allkeys-lru); move counters to the noeviction queue Redis if that matters.
export async function rateLimit(
    email: string,
    route: keyof typeof LIMITS,
): Promise<NextResponse | null> {
    const window = Math.floor(Date.now() / 1000 / WINDOW_SECONDS);
    // Not under userCacheKey, so invalidating the cache does not reset it.
    const key = `ratelimit:${route}:${email}:${window}`;
    const count = await getCacheService().countHit(key, WINDOW_SECONDS);
    if (count === null || count <= LIMITS[route]) return null;

    const retryAfter =
        WINDOW_SECONDS - (Math.floor(Date.now() / 1000) % WINDOW_SECONDS);
    return NextResponse.json(
        {
            code: 'RATE_LIMITED',
            message: `Too many requests. Try again in ${retryAfter} seconds.`,
            retryAfter,
        },
        { status: 429, headers: { 'Retry-After': String(retryAfter) } },
    );
}
