// Applies docker/migrations/*.sql in name order, each once, in a transaction.
import { readdir, readFile } from 'fs/promises';
import path from 'path';
import { Client } from 'pg';

const DIR = path.resolve(__dirname, '../../docker/migrations');

export async function migrate(connectionString: string): Promise<string[]> {
    const client = new Client({ connectionString });
    await client.connect();

    try {
        // Released when the connection closes.
        await client.query('SELECT pg_advisory_lock(7201)');
        await client.query(
            `CREATE TABLE IF NOT EXISTS schema_migrations (
                 name TEXT PRIMARY KEY,
                 applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
             )`,
        );
        // A database from before migrations already has the first schema.
        await client.query(
            `INSERT INTO schema_migrations (name)
             SELECT '001_init.sql'
             WHERE to_regclass('users') IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM schema_migrations)`,
        );

        const { rows } = await client.query<{ name: string }>(
            'SELECT name FROM schema_migrations',
        );
        const done = new Set(rows.map((r) => r.name));
        const pending = (await readdir(DIR))
            .filter((file) => file.endsWith('.sql') && !done.has(file))
            .sort();

        for (const file of pending) {
            const sql = await readFile(path.join(DIR, file), 'utf8');
            await client.query('BEGIN');
            await client.query(sql);
            await client.query(
                'INSERT INTO schema_migrations (name) VALUES ($1)',
                [file],
            );
            await client.query('COMMIT'); // A failure rolls back on close
        }
        return pending;
    } finally {
        await client.end();
    }
}

if (require.main === module) {
    migrate(process.env.DATABASE_URL!).then(
        (applied) =>
            console.log(`Migrations applied: ${applied.join(', ') || 'none'}`),
        (error) => {
            console.error('Migration failed:', error);
            process.exit(1);
        },
    );
}
