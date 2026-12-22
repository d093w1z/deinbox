import { readFile } from 'fs/promises';
import { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import { migrate } from './migrate';

describe('migrate', () => {
    it('upgrades a database created before migrations, keeping its data', async () => {
        const admin = new Client({
            connectionString: process.env.DATABASE_URL,
        });
        await admin.connect();
        await admin.query('CREATE DATABASE old_install');
        await admin.end();
        const url = new URL(process.env.DATABASE_URL!);
        url.pathname = '/old_install';

        const old = new Client({ connectionString: url.href });
        await old.connect();
        await old.query(
            await readFile('docker/migrations/001_init.sql', 'utf8'),
        );
        await old.query(
            `INSERT INTO users (email, gmail_id, last_sync_at)
             VALUES ('a@b.c', 'g', '2024-01-02 03:04:05')`,
        );

        expect(await migrate(url.href)).toEqual([
            '002_timestamptz.sql',
            '003_activity_log.sql',
            '004_cleanup_exclusions.sql',
            '005_cleanup_rules.sql',
        ]);
        expect(await migrate(url.href)).toEqual([]);

        const { rows } = await old.query<{ last_sync_at: Date }>(
            'SELECT last_sync_at FROM users',
        );
        expect(rows[0].last_sync_at.toISOString()).toBe(
            '2024-01-02T03:04:05.000Z',
        );
        await old.end();
    });
});
