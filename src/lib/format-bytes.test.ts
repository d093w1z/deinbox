import { expect, it } from 'vitest';
import { formatBytes } from './format-bytes';

it('formats sizes', () => {
    expect([0, 500, 1536, 1024 ** 3, 1024 ** 4].map(formatBytes)).toEqual([
        '0 B',
        '500.0 B',
        '1.5 KB',
        '1.0 GB',
        '1.0 TB',
    ]);
});
