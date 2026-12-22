import { z } from 'zod';

// Matches the ceiling on filter-resolved ids in message-filter.ts.
export const MAX_BULK_IDS = 20000;

const ids = z.array(z.string().min(1)).max(MAX_BULK_IDS);

const filterFields = z
    .strictObject({
        days: z.string().regex(/^\d+$/),
        direction: z.enum(['older', 'newer']),
        category: z.string().min(1),
        hasAttachment: z.boolean(),
        unreadOnly: z.boolean(),
        q: z.string().trim().min(1),
        sender: z.string().min(1),
        label: z.string().min(1),
        ids: ids.min(1),
        previewId: z.string().min(1),
        // Leaves out senders the user excluded from cleanup.
        skipExcluded: z.boolean(),
    })
    .partial();

// `direction` only says which side of `days` to take, `skipExcluded` only
// removes messages, and 'all' or false leave a field unfiltered, so none of
// those narrow anything.
const narrows = ({
    direction: _,
    skipExcluded: __,
    category,
    ...rest
}: z.infer<typeof filterFields>) =>
    Boolean(
        (category && category !== 'all') || Object.values(rest).some(Boolean),
    );

const FilterSchema = filterFields.refine(
    narrows,
    'Filter would match every message',
);

// What a cleanup rule may match on: a saved search over the synced mail.
export const RuleConditionsSchema = filterFields
    .pick({
        days: true,
        direction: true,
        category: true,
        hasAttachment: true,
        unreadOnly: true,
        q: true,
        sender: true,
    })
    .refine(narrows, 'A rule needs at least one condition');

// The only things a rule may do. Neither removes mail, so a rule can never
// lose anything on its own.
export const RuleActionSchema = z.enum(['archive', 'markRead']);

export const BulkActionSchema = z
    .strictObject({
        action: z.enum([
            'delete',
            'archive',
            'undelete',
            'unarchive',
            'untrash',
            'markRead',
            'markUnread',
        ]),
        messageIds: ids.optional(),
        filter: FilterSchema.optional(),
    })
    .refine(
        (body) => !body.messageIds !== !body.filter,
        'Provide either messageIds or filter',
    );

export type BulkFilter = z.infer<typeof FilterSchema>;
export type BulkAction = z.infer<typeof BulkActionSchema>['action'];
