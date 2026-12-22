import { z } from 'zod';

// Matches the ceiling on filter-resolved ids in message-filter.ts.
export const MAX_BULK_IDS = 20000;

const ids = z.array(z.string().min(1)).max(MAX_BULK_IDS);

const FilterSchema = z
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
    })
    .partial()
    // `direction` only says which side of `days` to take, and 'all' or
    // false leave a field unfiltered, so none of those narrow anything.
    .refine(
        ({ direction: _, category, ...rest }) =>
            (category && category !== 'all') ||
            Object.values(rest).some(Boolean),
        'Filter would match every message',
    );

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
