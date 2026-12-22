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

        page.once('dialog', (dialog) => void dialog.dismiss());
        await row.getByRole('button', { name: 'Delete' }).click();
        expect(await labels()).toEqual(['INBOX']);

        page.once('dialog', (dialog) => void dialog.accept());
        await row.getByRole('button', { name: 'Delete' }).click();
        await expect(page.getByText('Moved 3 emails to Trash')).toBeVisible();
        await expect(row).toBeHidden();
        expect(await labels()).toEqual(['TRASH']);

        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(row).toBeVisible();
        expect(await labels()).toEqual(['INBOX']);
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
