import { describe, expect, it } from 'vitest';
import { BulkActionSchema, RuleConditionsSchema } from './bulk-action-schema';
import { describeConditions, ruleRunFilter } from './cleanup-rule';

describe('cleanup rules', () => {
    it('only accepts conditions that narrow', () => {
        expect(RuleConditionsSchema.safeParse({}).success).toBe(false);
        expect(
            RuleConditionsSchema.safeParse({ category: 'all' }).success,
        ).toBe(false);
        expect(RuleConditionsSchema.safeParse({ label: 'TRASH' }).success).toBe(
            false,
        );
        expect(
            RuleConditionsSchema.safeParse({
                category: 'promotions',
                days: '90',
                direction: 'older',
            }).success,
        ).toBe(true);
    });

    it('describes conditions in plain words', () => {
        expect(
            describeConditions({
                category: 'promotions',
                days: '90',
                direction: 'older',
                unreadOnly: true,
            }),
        ).toBe('in promotions, older than 90 days, unread');
    });

    it('builds a run filter that skips exclusions and finished work', () => {
        const filter = ruleRunFilter('archive', { sender: 'a@b.c' });
        expect(filter).toEqual({
            sender: 'a@b.c',
            skipExcluded: true,
            label: 'INBOX',
        });
        // skipExcluded alone is never enough to act on, but with a
        // condition the bulk API accepts it.
        expect(
            BulkActionSchema.safeParse({ action: 'archive', filter }).success,
        ).toBe(true);
        expect(
            BulkActionSchema.safeParse({
                action: 'archive',
                filter: { skipExcluded: true },
            }).success,
        ).toBe(false);
        expect(ruleRunFilter('markRead', { sender: 'a@b.c' }).unreadOnly).toBe(
            true,
        );
    });
});
