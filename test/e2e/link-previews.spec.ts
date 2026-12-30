import { test, expect } from '@playwright/test';

import { testRoot } from './utils';

// What a link shows when it's shared or found by a search engine, and what
// a wrong link shows instead of a blank page.

const url = (p: string) => new URL(p, testRoot).toString();
const meta = (html: string, key: string) => (html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`)) || [])[1];

test('every public page previews with an image that loads', async ({ request }) => {
    for (const path of ['/', '/trails/pct', '/trails/all', '/explore', '/explore/shelter', '/brands', '/reviews', '/blog', '/supporters', '/kits', '/leaderboard']) {
        const html = await (await request.get(url(path))).text();
        const image = meta(html, 'og:image').replace(/&#x2F;/g, '/').replace(/&#x3D;/g, '=');
        expect(image, path).toMatch(/^https?:\/\//);
        const response = await request.get(image);
        expect(response.status(), `${path} ${image}`).toBe(200);
        expect(response.headers()['content-type']).toMatch(/^image\//);
    }
});

test('a trail previews with its own picture', async ({ request }) => {
    const html = await (await request.get(url('/trails/pct'))).text();
    expect(meta(html, 'og:image').replace(/&#x2F;/g, '/')).toContain('/og/trail/pct.png');
    expect((await request.get(url('/og/trail/pct.png'))).headers()['content-type']).toBe('image/png');
    expect((await request.get(url('/og/trail/no-such-trail.png'))).status()).toBe(404);
});

test("the app's public pages have their own title and address before scripts run", async ({ request }) => {
    const titles = new Set<string>();
    for (const path of ['/kits', '/leaderboard', '/supporter', '/developers']) {
        const html = await (await request.get(url(path))).text();
        titles.add((html.match(/<title>([^<]*)</) || [])[1]);
        expect(html).toContain(`<link rel="canonical" href="${url(path)}" />`);
        expect(html).not.toContain('{{');
    }
    expect(titles.size).toBe(4);
    expect(await (await request.get(url('/signin'))).text()).not.toContain('{{');
});

test('a wrong link gets a page with a way on; APIs and files stay plain', async ({ page, request }) => {
    for (const path of ['/no-such-page', '/g/123', '/@nobody.here.at.all', '/trails/nowhere', '/blog/no-such-post', '/r/zzzzzz', '/explore/no%20such']) {
        const response = await page.goto(url(path));
        expect(response!.status(), path).toBe(404);
        await expect(page.getByTestId('not-found').getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
        await expect(page.getByTestId('not-found').getByRole('link', { name: 'Go to the homepage' })).toBeVisible();
    }
    for (const path of ['/api/no-such-thing', '/images/nope.png']) {
        const response = await request.get(url(path));
        expect(response.status()).toBe(404);
        expect(await response.text()).not.toContain('not-found');
    }
});

test('built files are kept for good', async ({ request }) => {
    const html = await (await request.get(url('/explore'))).text();
    const asset = html.match(/\/dist\/assets\/[^'"]+/)![0];
    expect((await request.get(url(asset))).headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});
