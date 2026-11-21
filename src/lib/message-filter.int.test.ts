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

        expect(await find({})).toEqual(['inbox']);
        expect(await find({ ids: ['inbox', 'trash', 'someone-else'] })).toEqual(
            ['inbox'],
        );
        expect(await find({ label: 'TRASH' })).toEqual(['trash']);
        expect(await find({ q: 'label:spam' })).toEqual(['spam']);
    });
});
