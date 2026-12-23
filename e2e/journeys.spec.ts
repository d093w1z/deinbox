import { expect, test } from '@playwright/test';
import { encode } from 'next-auth/jwt';
import { EMAIL, GMAIL_URL, SECRET } from './env';

test.describe.configure({ mode: 'serial' });

test('a signed-out visitor is sent to the login page', async ({ page }) => {
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/login/);
});

test.describe('signed in', () => {
    test.beforeEach(async ({ context, baseURL }) => {
        const value = await encode({
            secret: SECRET,
            token: {
                email: EMAIL,
                name: 'E2E',
                sub: 'e2e',
                accessTokenExpires: Date.now() + 3_600_000,
            },
        });
        await context.addCookies([
            { name: 'next-auth.session-token', value, url: baseURL },
        ]);
    });

    test('syncs the mailbox', async ({ page }) => {
        await page.goto('/sync-status');
        await page.getByRole('button', { name: 'Start Sync' }).click();
        await expect(page.getByText('303 of 303 emails')).toBeVisible({
            timeout: 30_000,
        });
    });

    test('the dashboard lists cleanup opportunities', async ({ page }) => {
        await page.goto('/dashboard');
        await expect(
            page.getByRole('heading', { name: 'Cleanup opportunities' }),
        ).toBeVisible();
        await page.getByRole('link', { name: /^Review Primary/ }).click();
        await expect(page).toHaveURL(/\/emails\?category=primary/);
    });

    test('deletes a sender group and undoes it', async ({ page, request }) => {
        const labels = async () => {
            const res = await request.get(`${GMAIL_URL}/__messages`);
            const messages = (await res.json()) as Record<
                string,
                { labels: string[] }
            >;
            return messages.news0.labels;
        };

        await page.goto('/sender-groups');
        const row = page.getByRole('row', { name: /news@example\.com/ });

        await row.getByRole('button', { name: 'Delete' }).click();
        const dialog = page.getByRole('dialog', {
            name: 'Move 3 emails to Trash?',
        });
        await expect(dialog.getByText('3 primary')).toBeVisible();
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        expect(await labels()).toEqual(['INBOX']);

        await row.getByRole('button', { name: 'Delete' }).click();
        await dialog
            .getByRole('button', { name: 'Move 3 emails to Trash' })
            .click();
        await expect(page.getByText('Moved 3 emails to Trash')).toBeVisible();
        await expect(row).toBeHidden();
        expect(await labels()).toEqual(['TRASH']);

        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(row).toBeVisible();
        expect(await labels()).toEqual(['INBOX']);

        await page.goto('/activity');
        await expect(page.getByText('Moved 3 emails to Trash')).toBeVisible();
        await expect(
            page.getByText('Restored 3 emails to the inbox'),
        ).toBeVisible();
    });

    test('an excluded sender cannot be archived or deleted', async ({
        page,
    }) => {
        await page.goto('/sender-groups');
        const row = page.getByRole('row', { name: /news@example\.com/ });
        await row.getByRole('button', { name: 'Exclude from cleanup' }).click();
        await expect(row.getByText('Excluded from cleanup')).toBeVisible();
        await expect(
            row.getByRole('button', { name: 'Delete' }),
        ).toBeDisabled();
        await expect(
            row.getByRole('button', { name: 'Archive' }),
        ).toBeDisabled();

        await row.getByRole('button', { name: 'Include in cleanup' }).click();
        await expect(row.getByRole('button', { name: 'Delete' })).toBeEnabled();
    });

    test('filters show as chips that can be removed', async ({ page }) => {
        await page.goto('/emails');
        await page.getByRole('button', { name: 'Over 5 MB' }).click();
        await expect(
            page.getByRole('button', { name: 'Remove filter larger:5m' }),
        ).toBeVisible();
        await expect(
            page.getByText('No emails match these filters.'),
        ).toBeVisible();

        await page.getByRole('button', { name: 'Clear all' }).click();
        await expect(page.getByText('303 emails')).toBeVisible();
        await expect(
            page.getByRole('button', { name: 'Clear all' }),
        ).toBeHidden();
    });

    test('selects with the keyboard and marks every match unread', async ({
        page,
        request,
    }) => {
        await page.goto('/emails?q=example.com');
        await expect(page.getByText('303 emails')).toBeVisible();

        await page.keyboard.press('j');
        await page.keyboard.press('x');
        await expect(page.getByText('1 selected')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByText('1 selected')).toBeHidden();

        const boxes = page.getByRole('checkbox', { name: 'Select row' });
        await boxes.nth(1).click();
        await boxes.nth(4).click({ modifiers: ['Shift'] });
        await expect(page.getByText('4 selected')).toBeVisible();
        await page.keyboard.press('Escape');

        await page.keyboard.press('Control+a');
        await expect(page.getByText('50 selected')).toBeVisible();
        await page.getByRole('button', { name: /Select all 303/ }).click();
        await expect(page.getByText('303 selected')).toBeVisible();

        await page.getByRole('button', { name: 'Mark as unread' }).click();
        await expect(
            page.getByText('Marked 303 emails as unread'),
        ).toBeVisible();

        const res = await request.get(`${GMAIL_URL}/__messages`);
        const messages = (await res.json()) as Record<
            string,
            { labels: string[] }
        >;
        expect(messages.news0.labels).toContain('UNREAD');
    });

    test('shows emails as cards on a narrow screen', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 800 });
        await page.goto('/emails');
        await expect(page.getByText('303 emails')).toBeVisible();
        await expect(page.getByRole('table')).toBeHidden();

        await page
            .getByRole('listitem')
            .first()
            .getByRole('checkbox', { name: 'Select row' })
            .click();
        await expect(page.getByText('1 selected')).toBeVisible();
    });

    test('creates a rule, previews it and runs it with undo', async ({
        page,
        request,
    }) => {
        const inInbox = async () => {
            const res = await request.get(`${GMAIL_URL}/__messages`);
            const messages = (await res.json()) as Record<
                string,
                { labels: string[] }
            >;
            return messages.news0.labels.includes('INBOX');
        };

        await page.goto('/rules');
        await page.getByLabel('Name').fill('Newsletters');
        await page
            .getByLabel('From sender (exact address)')
            .fill('news@example.com');
        await page.getByRole('button', { name: 'Preview matches' }).click();
        await expect(
            page.getByText('3 emails would be archived now.'),
        ).toBeVisible();
        await page.getByRole('button', { name: 'Save rule' }).click();
        await expect(page.getByText('Rule saved')).toBeVisible();

        await page.getByRole('button', { name: 'Run now Newsletters' }).click();
        const dialog = page.getByRole('dialog', { name: 'Archive 3 emails?' });
        await dialog.getByRole('button', { name: 'Archive 3 emails' }).click();
        await expect(page.getByText('Archived 3 emails')).toBeVisible();
        expect(await inInbox()).toBe(false);

        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByText('Restored')).toBeVisible();
        expect(await inInbox()).toBe(true);

        await page
            .getByRole('button', { name: 'Delete rule Newsletters' })
            .click();
        await expect(page.getByText('No rules yet.')).toBeVisible();
    });

    test('a failed load can be retried', async ({ page }) => {
        let fail = true;
        await page.route('**/api/analytics/categories', (route) => {
            if (!fail) return route.continue();
            fail = false;
            return route.abort();
        });
        await page.goto('/category-groups');
        await expect(
            page.getByText('Failed to load categories.'),
        ).toBeVisible();
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(page.getByRole('table')).toBeVisible();
    });

    test('stops a running sync', async ({ page, request }) => {
        // Forces a slow full sync, so there is something to stop.
        await request.post(`${GMAIL_URL}/__control`, {
            data: { expireHistory: true, delayMs: 500 },
        });

        await page.goto('/sync-status');
        await page.getByRole('button', { name: 'Sync Again' }).click();
        await page.getByRole('button', { name: 'Stop Sync' }).click();
        await expect(page.getByText(/^cancelled$/i).first()).toBeVisible();
    });
});
