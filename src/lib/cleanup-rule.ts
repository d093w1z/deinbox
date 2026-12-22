import type { z } from 'zod';
import type { BulkFilter, RuleActionSchema } from './bulk-action-schema';
import type { RuleConditionsSchema } from './bulk-action-schema';

export type RuleConditions = z.infer<typeof RuleConditionsSchema>;
export type RuleAction = z.infer<typeof RuleActionSchema>;

export const ACTION_LABELS: Record<RuleAction, string> = {
    archive: 'Archive',
    markRead: 'Mark as read',
};

// What a run actually touches: the rule's conditions, minus excluded
// senders, and only mail the action would change (still in the inbox, or
// still unread).
export function ruleRunFilter(
    action: RuleAction,
    conditions: RuleConditions,
): BulkFilter {
    return {
        ...conditions,
        skipExcluded: true,
        ...(action === 'archive' ? { label: 'INBOX' } : { unreadOnly: true }),
    };
}

// The conditions in plain words, for the rules list.
export function describeConditions(c: RuleConditions): string {
    const parts: string[] = [];
    if (c.sender) parts.push(`from ${c.sender}`);
    if (c.category && c.category !== 'all') parts.push(`in ${c.category}`);
    if (c.days) {
        parts.push(
            `${c.direction === 'newer' ? 'newer' : 'older'} than ${c.days} days`,
        );
    }
    if (c.unreadOnly) parts.push('unread');
    if (c.hasAttachment) parts.push('with an attachment');
    if (c.q) parts.push(`matching “${c.q}”`);
    return parts.join(', ');
}
