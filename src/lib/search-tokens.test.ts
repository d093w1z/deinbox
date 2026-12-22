import { describe, expect, it } from 'vitest';
import { operatorTokens, removeToken, toggleToken } from './search-tokens';

describe('search tokens', () => {
    it('lists only the operators, not plain words', () => {
        expect(
            operatorTokens(
                'invoice from:amazon larger:5m note:x older_than:1y',
            ),
        ).toEqual(['from:amazon', 'larger:5m', 'older_than:1y']);
    });

    it('removes one token and keeps the rest', () => {
        expect(removeToken('invoice from:a is:unread', 'from:a')).toBe(
            'invoice is:unread',
        );
    });

    it('toggles a token on and off', () => {
        const on = toggleToken('invoice', 'is:unread');
        expect(on).toBe('invoice is:unread');
        expect(toggleToken(on, 'is:unread')).toBe('invoice');
    });
});
