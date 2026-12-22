import { describe, expect, it } from 'vitest';
import { BulkActionSchema, MAX_BULK_IDS } from './bulk-action-schema';

const valid = (body: object) =>
    BulkActionSchema.safeParse({ action: 'delete', ...body }).success;

describe('BulkActionSchema', () => {
    it('accepts an id list or a filter that narrows', () => {
        expect(valid({ messageIds: ['a'] })).toBe(true);
        expect(valid({ messageIds: [] })).toBe(true);
        expect(
            BulkActionSchema.safeParse({
                action: 'markRead',
                messageIds: ['a'],
            }).success,
        ).toBe(true);
        expect(valid({ filter: { sender: 'a@b.com' } })).toBe(true);
        expect(valid({ filter: { days: '30', direction: 'older' } })).toBe(
            true,
        );
    });

    it.each([
        {},
        { filter: {} },
        { filter: { sendr: 'a@b.com' } },
        { filter: { days: 'abc' } },
        { filter: { direction: 'older' } },
        { filter: { category: 'all', unreadOnly: false } },
        { filter: { q: '   ' } },
        { filter: { ids: [] } },
        { messageIds: [1] },
        { messageIds: Array<string>(MAX_BULK_IDS + 1).fill('a') },
        { messageIds: ['a'], filter: { sender: 'a@b.com' } },
    ])('rejects %#', (body) => {
        expect(valid(body)).toBe(false);
    });
});
