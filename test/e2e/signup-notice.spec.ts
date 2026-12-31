import { test, expect } from '@playwright/test';

import { testRoot } from './utils';

// Everywhere an account can be made says what making one agrees to.

const url = (p: string) => new URL(p, testRoot).toString();

for (const path of ['/', '/register', '/signin']) {
    test(`${path} links the terms and privacy pages and gives the minimum age`, async ({ page }) => {
        await page.goto(url(path));
        const notice = page.getByTestId('signup-notice');
        await expect(notice).toBeVisible();
        await expect(notice).toContainText("By creating an account, you agree to our Terms of Use and confirm that you're 13 or older.");
        await expect(notice.getByRole('link', { name: 'Terms of Use' })).toHaveAttribute('href', '/terms');
        await expect(notice.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
    });
}

test('in German too, with both links in place', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'de-DE' });
    const page = await context.newPage();
    await page.goto(url('/register'));
    const notice = page.getByTestId('signup-notice');
    await expect(notice).toContainText('13 Jahre');
    await expect(notice).not.toContainText('{');
    await expect(notice.getByRole('link')).toHaveCount(2);
    await context.close();
});
