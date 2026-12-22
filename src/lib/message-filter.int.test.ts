import { describe, expect, it } from 'vitest';
import { createUser, insertMessage } from '../../test/helpers';
import type { MessageFilterParams } from './message-filter';
import { resolveFilteredMessageIds } from './message-filter';

describe('resolveFilteredMessageIds', () => {
    it('hides trash and spam unless asked for', async () => {
        const { id } = await createUser();
        const other = await createUser();
        await insertMessage(id, 'inbox');
        await insertMessage(id, 'trash', { labels: ['TRASH'] });
        await insertMessage(id, 'spam', { labels: ['SPAM'] });
        await insertMessage(other.id, 'someone-else');

        const find = async (params: MessageFilterParams) =>
            (await resolveFilteredMessageIds(id, params)).sort();

        expect(await find({ days: '36500' })).toEqual(['inbox']);
        expect(await find({ ids: ['inbox', 'trash', 'someone-else'] })).toEqual(
            ['inbox'],
        );
        expect(await find({ label: 'TRASH' })).toEqual(['trash']);
        expect(await find({ q: 'label:spam' })).toEqual(['spam']);
    });

    it('matches nothing when the filter adds no condition', async () => {
        const { id } = await createUser();
        await insertMessage(id, 'inbox', { labels: ['INBOX'] });

        expect(await resolveFilteredMessageIds(id, { q: 'from:""' })).toEqual(
            [],
        );
    });

    it('filters by size', async () => {
        const { id } = await createUser();
        await insertMessage(id, 'small', { size: 100 });
        await insertMessage(id, 'big', { size: 5000 });

        const find = (q: string) => resolveFilteredMessageIds(id, { q });
        expect(await find('larger:1k')).toEqual(['big']);
        expect(await find('smaller:1k')).toEqual(['small']);
    });
});
