import { defineConfig } from '@playwright/test';
import { APP_URL } from './e2e/env';

export default defineConfig({
    testDir: 'e2e',
    workers: 1,
    use: { baseURL: APP_URL, trace: 'retain-on-failure' },
    webServer: {
        command: 'node --import tsx e2e/stack.ts',
        url: `${APP_URL}/login`,
        timeout: 300_000,
        // So the script gets to remove its containers.
        gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
    },
});
