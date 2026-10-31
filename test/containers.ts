import { execFileSync } from 'child_process';
import path from 'path';
import { setTimeout as sleep } from 'timers/promises';

const docker = (...args: string[]) =>
    execFileSync('docker', args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();

const hostPort = (id: string, port: number) =>
    docker('port', id, `${port}/tcp`).split('\n')[0].split(':').pop();

async function waitFor(id: string, ...command: string[]) {
    for (let i = 0; i < 120; i++) {
        try {
            docker('exec', id, ...command);
            return;
        } catch {
            await sleep(250);
        }
    }
    throw new Error(`Container never became ready: ${command.join(' ')}`);
}

// Always starts its own containers and overwrites the connection strings,
// so these tests can't touch the development database.
export default async function setup() {
    const initSql = path.resolve(__dirname, '../docker/init.sql');
    const containers: string[] = [];
    const teardown = () => {
        if (containers.length) docker('rm', '-f', '-v', ...containers);
    };

    try {
        const postgres = docker(
            ...['run', '-d', '-p', '127.0.0.1::5432'],
            ...['-e', 'POSTGRES_PASSWORD=test'],
            ...['-v', `${initSql}:/docker-entrypoint-initdb.d/init.sql:ro`],
            'postgres:16',
        );
        containers.push(postgres);
        const redis = docker(
            ...['run', '-d', '-p', '127.0.0.1::6379', 'redis:7-alpine'],
        );
        containers.push(redis);

        process.env.DATABASE_URL = `postgres://postgres:test@127.0.0.1:${hostPort(postgres, 5432)}/postgres`;
        process.env.REDIS_URL = `redis://127.0.0.1:${hostPort(redis, 6379)}`;
        process.env.REDIS_BULLMQ_URL = process.env.REDIS_URL;

        // Over TCP: while init.sql runs, postgres only listens on a socket.
        await waitFor(
            ...([postgres, 'pg_isready', '-h', '127.0.0.1'] as const),
        );
        await waitFor(redis, 'redis-cli', 'ping');
    } catch (error) {
        teardown();
        throw error;
    }

    return teardown;
}
