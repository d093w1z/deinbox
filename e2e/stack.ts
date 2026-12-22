// Runs the built app and the worker against disposable containers and a
// fake Gmail, so the tests never touch real data.
import { spawn, spawnSync } from 'child_process';
import setupContainers from '../test/containers';
import { APP_URL, EMAIL, GMAIL_URL, SECRET } from './env';
import { fakeGmail } from './fake-gmail';

async function main() {
    const teardown = await setupContainers();
    const env = {
        ...process.env,
        ENCRYPTION_KEY: 'ab'.repeat(32),
        GOOGLE_CLIENT_ID: 'e2e',
        GOOGLE_CLIENT_SECRET: 'e2e',
        NEXTAUTH_SECRET: SECRET,
        NEXTAUTH_URL: APP_URL,
        GMAIL_API_URL: `${GMAIL_URL}/`,
        NEXT_DIST_DIR: '.next-e2e',
        NODE_ENV: 'production' as const,
    };
    Object.assign(process.env, env);

    const children: ReturnType<typeof spawn>[] = [];
    const stop = () => {
        children.forEach((child) => child.kill());
        teardown();
        process.exit(0);
    };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);

    const { db } = await import('../src/lib/db');
    const { encrypt } = await import('../src/lib/encryption');
    await db.query(
        `INSERT INTO users (email, name, gmail_id, access_token_encrypted)
         VALUES ($1, 'E2E', 'e2e', $2)`,
        [EMAIL, encrypt('fake-token')],
    );
    fakeGmail.listen(Number(new URL(GMAIL_URL).port), '127.0.0.1');

    const build = spawnSync('npx', ['next', 'build', '--no-lint'], {
        env,
        stdio: 'inherit',
    });
    if (build.status !== 0) {
        teardown();
        process.exit(1);
    }

    const run = (command: string, ...args: string[]) =>
        children.push(spawn(command, args, { env, stdio: 'inherit' }));
    run('node', 'node_modules/.bin/next', 'start', '-p', new URL(APP_URL).port);
    run('node', '--import', 'tsx', 'src/workers/email-sync.worker.ts');
}

void main();
