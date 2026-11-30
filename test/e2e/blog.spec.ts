import fs from 'node:fs';
import path from 'node:path';

import { test, expect, Browser, Page } from '@playwright/test';

import { testRoot } from './utils';

// The blog (server/blog.js): posts written in the owner's editor, read at
// /blog, with gear cards filled in live from the catalog, and the SEO a
// post needs (canonical, Open Graph, structured data, sitemap, RSS).

const url = (p: string) => new URL(p, testRoot).toString();
const png = fs.readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../public/images/icon-512.png'));

async function owner(browser: Browser, workerIndex: number) {
    const page = await (await browser.newContext()).newPage();
    const username = `wge2eowner${workerIndex}`;
    const r = await page.request.post(url('/register'), { data: { username, email: `${username}@example.com`, password: 'testtest' } });
    if (r.status() !== 200) expect((await page.request.post(url('/signin'), { data: { username, password: 'testtest' } })).status()).toBe(200);
    return page;
}

async function catalogGear(o: Page, tag: string) {
    const csv = ['sku,name,brand,category,weight,unit,price,status',
        `${tag}-1,Shelter One ${tag},${tag},Tent,32,oz,350,published`,
        `${tag}-2,Shelter Two ${tag},${tag},Tent,24,oz,450,published`].join('\n');
    expect((await o.request.post(url('/api/admin/catalog/import/apply'), { data: { csv } })).ok()).toBe(true);
    const items = (await (await o.request.get(url(`/api/admin/catalog?q=${encodeURIComponent(tag)}`))).json()).items;
    return [items.find((i: any) => i.name.startsWith('Shelter One')).id, items.find((i: any) => i.name.startsWith('Shelter Two')).id];
}

const doc = (...content: any[]) => ({ type: 'doc', content });
const p = (text: string, marks?: any[]) => ({ type: 'paragraph', content: [marks ? { type: 'text', text, marks } : { type: 'text', text }] });

test('a published post: cards on /blog, the post with live gear cards, tags, feed, sitemap and SEO', async ({ browser, page }, testInfo) => {
    test.setTimeout(90000);
    const o = await owner(browser, testInfo.workerIndex);
    const tag = `bl${Date.now().toString(36)}${testInfo.workerIndex}`;
    const [one, two] = await catalogGear(o, tag);

    // A picture for the post.
    const up = await o.request.post(url('/api/admin/blog/image'), { multipart: { image: { name: 'hero.png', mimeType: 'image/png', buffer: png } } });
    expect(up.status()).toBe(200);
    const { url: hero, medium } = await up.json();
    expect(hero).toMatch(/^\/userimages\/.+\.webp$/);
    expect((await o.request.get(url(medium))).status()).toBe(200);

    const created = await (await o.request.post(url('/api/admin/blog'), { data: { title: `Two shelters ${tag}` } })).json();
    const id = created.post.id;
    expect(created.post).toMatchObject({ slug: `two-shelters-${tag}`, state: 'draft' });

    // A draft isn't public; its preview is the team's only.
    expect((await page.request.get(url(`/blog/two-shelters-${tag}`))).status()).toBe(404);
    expect((await o.request.get(url(`/blog/preview/${id}`))).status()).toBe(200);
    const stranger = await page.request.get(url(`/blog/preview/${id}`), { maxRedirects: 0 });
    expect(stranger.status()).toBe(302);

    const content = doc(
        p('We pitched both. '),
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'The lighter one' }] },
        { type: 'gearCard', attrs: { ids: [two] } },
        p('Side by side:'),
        { type: 'gearCard', attrs: { ids: [one, two] } },
        { type: 'youtube', attrs: { videoId: 'dQw4w9WgXcQ', caption: 'Pitching it' } },
        p('<b>not bold</b>'),
        p('more on Explore', [{ type: 'link', attrs: { href: '/explore/shelter' } }]),
        p('bad link', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]),
        { type: 'image', attrs: { src: hero, alt: 'Both at camp', caption: 'Camp one' } },
    );
    const saved = await o.request.put(url(`/api/admin/blog/${id}`), {
        data: { content, excerpt: `Which shelter to carry ${tag}.`, tags: [`Shelters ${tag}`, 'Gear reviews'], featureImage: hero, featureAlt: 'Two tents', seoDescription: `We compared two shelters ${tag}.`, status: 'published' },
    });
    expect(saved.status()).toBe(200);
    expect((await saved.json()).post.state).toBe('published');

    // /blog: newest first, as the featured card.
    await page.goto(url('/blog'));
    await expect(page.getByTestId('nav-blog')).toBeVisible();
    await expect(page.getByTestId('blog-featured')).toContainText(`Two shelters ${tag}`);
    await expect(page.getByTestId('blog-featured')).toContainText(`#Shelters ${tag}`);

    // The post.
    await page.getByTestId('blog-featured').getByRole('link', { name: `Two shelters ${tag}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/blog/two-shelters-${tag}$`));
    await expect(page.getByTestId('post-title')).toHaveText(`Two shelters ${tag}`);
    const body = page.getByTestId('post-body');
    const card = body.getByTestId('post-gear-card');
    await expect(card).toContainText(`Shelter Two ${tag}`);
    await expect(card).toContainText(/24 oz|680 g/);
    await expect(card.locator('a')).toHaveAttribute('href', `/g/${two}`);
    const compare = body.getByTestId('post-compare-card');
    await expect(compare).toContainText(`Shelter One ${tag}`);
    await expect(compare.locator('.wgPostLightest')).toContainText(/24 oz|680 g/);
    await expect(compare.locator('.wgPostCompareCta')).toHaveAttribute('href', `/compare?ids=${one},${two}`);
    await expect(body.locator('iframe')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    await expect(body).toContainText('<b>not bold</b>');
    await expect(body.locator('p b')).toHaveCount(0);
    await expect(body.locator('a[href="/explore/shelter"]')).toHaveText('more on Explore');
    await expect(body.getByText('bad link')).toBeVisible();
    await expect(body.locator('a[href^="javascript"]')).toHaveCount(0);
    await expect(body.locator('h2#the-lighter-one')).toHaveText('The lighter one');
    await expect(body.locator('figure.wgPostImage img')).toHaveAttribute('alt', 'Both at camp');

    // SEO.
    const head = page.locator('head');
    await expect(head.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/blog/two-shelters-${tag}$`));
    await expect(head.locator('meta[name="description"]')).toHaveAttribute('content', `We compared two shelters ${tag}.`);
    await expect(head.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
    await expect(head.locator('meta[property="og:image"]')).toHaveAttribute('content', new RegExp(`^https?://.+${hero.replace(/[.]/g, '\\.')}$`));
    await expect(head.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    const ld = JSON.parse(await head.locator('script[type="application/ld+json"]').textContent() || '[]');
    expect(ld[0]).toMatchObject({ '@type': 'BlogPosting', headline: `Two shelters ${tag}`, keywords: `Shelters ${tag}, Gear reviews` });
    expect(ld[1]['@type']).toBe('BreadcrumbList');

    // The tag's page, and the feed.
    await page.goto(url(`/blog/tag/shelters-${tag}`));
    await expect(page.getByTestId('blog-heading')).toHaveText(`Shelters ${tag}`);
    await expect(page.getByTestId('blog-featured')).toContainText(`Two shelters ${tag}`);
    const rss = await (await page.request.get(url('/blog/rss.xml'))).text();
    expect(rss).toContain(`<title>Two shelters ${tag}</title>`);
    expect(rss).toContain('<content:encoded><![CDATA[');

    // Renamed: the old address redirects.
    expect((await o.request.put(url(`/api/admin/blog/${id}`), { data: { slug: `shelters-compared-${tag}` } })).status()).toBe(200);
    const old = await page.request.get(url(`/blog/two-shelters-${tag}`), { maxRedirects: 0 });
    expect(old.status()).toBe(301);
    expect(old.headers().location).toBe(`/blog/shelters-compared-${tag}`);

    // The sitemap gets it (rebuilt a few seconds after publishing).
    await expect.poll(async () => {
        const index = await (await page.request.get(url('/sitemap.xml'))).text();
        const files = [...index.matchAll(/<loc>[^<]*\/sitemaps\/(blog-\d+\.xml)<\/loc>/g)].map((m) => m[1]);
        const all = await Promise.all(files.map(async (f) => (await page.request.get(url(`/sitemaps/${f}`))).text()));
        return all.join('');
    }, { timeout: 20000 }).toContain(`/blog/shelters-compared-${tag}`);

    // Scheduled for later: not public yet.
    expect((await o.request.put(url(`/api/admin/blog/${id}`), { data: { publishedAt: new Date(Date.now() + 86400000).toISOString() } })).status()).toBe(200);
    expect((await page.request.get(url(`/blog/shelters-compared-${tag}`))).status()).toBe(404);
    expect((await o.request.delete(url(`/api/admin/blog/${id}`))).status()).toBe(200);
    await o.context().close();
});

test('the editor: write, paste a gear link for a live card, add a picture, publish', async ({ browser, browserName }, testInfo) => {
    test.setTimeout(90000);
    const o = await owner(browser, testInfo.workerIndex);
    const tag = `ed${Date.now().toString(36)}${testInfo.workerIndex}`;
    const [one, two] = await catalogGear(o, tag);
    await o.setViewportSize({ width: 1400, height: 900 });

    await o.goto(url('/owner/blog'));
    await o.getByTestId('blog-new').click();
    await expect(o).toHaveURL(/\/owner\/blog\/[0-9a-f-]{36}$/);
    await o.getByTestId('editor-title').fill(`Light shelters ${tag}`);
    await o.getByTestId('editor-excerpt').fill('Two shelters, one winner.');
    const body = o.getByTestId('editor-body').locator('.tiptap');
    await body.click();
    await o.keyboard.type('We carried both on the same trip.');
    await o.keyboard.press('Enter');

    // A gear link pasted on its own: a live gear card; then a comparison.
    // Firefox ignores clipboard data on a made-up paste event, so there the
    // toolbar's gear button (which asks for the link) puts them in.
    const paste = async (text: string) => {
        if (browserName === 'firefox') {
            o.once('dialog', (d) => d.accept(text));
            await o.getByTestId('tool-gear').click();
            return;
        }
        await body.evaluate((el, t) => {
            const data = new DataTransfer();
            data.setData('text/plain', t);
            el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
        }, text);
    };
    await paste(url(`/g/${one}`));
    await expect(o.getByTestId('editor-gear-card')).toHaveCount(1);
    await expect(o.getByTestId('editor-gear-item')).toContainText(`Shelter One ${tag}`);
    await paste(url(`/compare?ids=${one},${two}`));
    await expect(o.getByTestId('editor-gear-card')).toHaveCount(2);
    await expect(o.getByTestId('editor-gear-card').nth(1).getByTestId('editor-gear-item')).toHaveCount(2);

    // A live list from an Explore link, from the toolbar.
    o.once('dialog', (d) => d.accept(url(`/explore/tent?brand=${tag}&sort=weight`)));
    await o.getByTestId('tool-list').click();
    await expect(o.getByTestId('editor-gear-list').getByTestId('editor-list-item')).toHaveCount(2);
    await expect(o.getByTestId('editor-gear-list').getByTestId('editor-list-item').first()).toContainText(`Shelter Two ${tag}`);

    // A picture, with alt text.
    await o.getByTestId('tool-image').setInputFiles({ name: 'camp.png', mimeType: 'image/png', buffer: png });
    await expect(o.getByTestId('editor-image')).toHaveCount(1);
    await o.getByTestId('image-alt').fill('Camp at dusk');

    // Search settings, then publish.
    await o.getByTestId('editor-tags').fill(`Shelters ${tag}`);
    await o.getByTestId('editor-tags').press('Tab');
    await o.getByTestId('editor-seo-description').fill('Which light shelter to carry.');
    await expect(o.getByTestId('editor-google')).toContainText(`Light shelters ${tag}`);
    await expect(o.getByTestId('editor-saved')).toHaveText('Saved', { timeout: 10000 });
    await o.getByTestId('editor-publish').click();
    await expect(o.getByTestId('editor-state')).toHaveText('Published');

    // On the blog.
    const reader = await (await browser.newContext()).newPage();
    await reader.goto(url(`/blog/light-shelters-${tag}`));
    await expect(reader.getByTestId('post-title')).toHaveText(`Light shelters ${tag}`);
    await expect(reader.getByTestId('post-body')).toContainText('We carried both on the same trip.');
    await expect(reader.getByTestId('post-gear-card')).toContainText(`Shelter One ${tag}`);
    await expect(reader.getByTestId('post-compare-card')).toContainText(`Shelter Two ${tag}`);
    await expect(reader.getByTestId('post-gear-list').locator('tbody tr')).toHaveCount(2);
    await expect(reader.locator('figure.wgPostImage img')).toHaveAttribute('alt', 'Camp at dusk');
    await expect(reader.locator('meta[name="description"]')).toHaveAttribute('content', 'Which light shelter to carry.');
    await reader.context().close();

    // It's on the list, published.
    await o.goto(url('/owner/blog'));
    await expect(o.getByTestId('blog-row').filter({ hasText: `Light shelters ${tag}` }).getByTestId('blog-state')).toHaveText('Published');
    await o.context().close();
});

test('a live list from an Explore link; Featured in, From the blog, Updated, the disclosure and structured data', async ({ browser, page }, testInfo) => {
    test.setTimeout(90000);
    const o = await owner(browser, testInfo.workerIndex);
    const tag = `ll${Date.now().toString(36)}${testInfo.workerIndex}`;
    const csv = ['sku,name,brand,category,weight,unit,price,status',
        `${tag}-1,Heavy pad ${tag},${tag},Sleeping Pad,20,oz,150,published`,
        `${tag}-2,Light pad ${tag},${tag},Sleeping Pad,12,oz,0,published`,
        `${tag}-3,Middle pad ${tag},${tag},Sleeping Pad,16,oz,180,published`].join('\n');
    expect((await o.request.post(url('/api/admin/catalog/import/apply'), { data: { csv } })).ok()).toBe(true);
    const items = (await (await o.request.get(url(`/api/admin/catalog?q=${encodeURIComponent(tag)}`))).json()).items;
    const idOf = (n: string) => items.find((i: any) => i.name.startsWith(n)).id;
    const href = `/explore/sleeping-pad?brand=${tag}&sort=weight`;

    // The editor's preview of the list.
    const preview = await (await o.request.get(url(`/api/admin/blog/list?href=${encodeURIComponent(href)}&limit=10`))).json();
    expect(preview.items.map((i: any) => i.name)).toEqual([`Light pad ${tag}`, `Middle pad ${tag}`, `Heavy pad ${tag}`]);

    const { post } = await (await o.request.post(url('/api/admin/blog'), { data: { title: `Lightest pads ${tag}` } })).json();
    const content = doc(p('By listed weight:'), { type: 'gearList', attrs: { href, limit: 10 } });
    // Published three days ago, so a later catalog change shows as "Updated".
    expect((await o.request.put(url(`/api/admin/blog/${post.id}`), {
        data: { content, status: 'published', publishedAt: new Date(Date.now() - 3 * 86400000).toISOString() },
    })).status()).toBe(200);

    await page.goto(url(`/blog/lightest-pads-${tag}`));
    const list = page.getByTestId('post-gear-list');
    await expect(list.locator('tbody tr')).toHaveCount(3);
    await expect(list.locator('tbody tr').first()).toContainText(`Light pad ${tag}`);
    await expect(list.locator('tbody tr').last()).toContainText(`Heavy pad ${tag}`);
    await expect(list).toContainText('3 of 3 matching');
    await expect(page.getByTestId('post-gear-list-all')).toHaveAttribute('href', href);
    // It shows catalog gear, so the disclosure is at the top.
    await expect(page.getByTestId('post-disclosure')).toContainText('may earn Waymark Gear a commission');
    const ld = JSON.parse(await page.locator('head script[type="application/ld+json"]').textContent() || '[]');
    const itemList = ld.find((x: any) => x['@type'] === 'ItemList');
    expect(itemList.itemListElement.map((x: any) => x.name)).toEqual([`${tag} Light pad ${tag}`, `${tag} Middle pad ${tag}`, `${tag} Heavy pad ${tag}`]);

    // Its gear changed after it was published (it was all added since): "Updated".
    await expect(page.getByTestId('post-updated')).toContainText('Updated');
    // And a later catalog edit still reads through.
    const edit = await o.request.put(url(`/api/admin/catalog/${idOf('Middle pad')}`), { data: { name: `Middle pad ${tag}`, brand: tag, category: 'Sleeping Pad', weight: '15', unit: 'oz', price: '170', status: 'published' } });
    expect(edit.ok()).toBe(true);
    await page.goto(url(`/blog/lightest-pads-${tag}`));
    await expect(page.getByTestId('post-updated')).toContainText('Updated');

    // The gear page: Featured in, and Product data (an offer only with a price, no rating without ratings).
    await page.goto(url(`/g/${idOf('Light pad')}`));
    await expect(page.getByTestId('gear-featured-in')).toContainText(`Lightest pads ${tag}`);
    const gearLd = JSON.parse(await page.locator('head script[type="application/ld+json"]').textContent() || '[]');
    const product = gearLd.find((x: any) => x['@type'] === 'Product');
    expect(product).toMatchObject({ name: `${tag} Light pad ${tag}`, brand: { name: tag }, weight: { unitCode: 'GRM' } });
    expect(product.offers).toBeUndefined();
    expect(product.aggregateRating).toBeUndefined();
    expect(gearLd.find((x: any) => x['@type'] === 'BreadcrumbList').itemListElement.length).toBeGreaterThanOrEqual(3);
    await page.goto(url(`/g/${idOf('Heavy pad')}`));
    const heavy = JSON.parse(await page.locator('head script[type="application/ld+json"]').textContent() || '[]').find((x: any) => x['@type'] === 'Product');
    expect(heavy.offers).toMatchObject({ price: '150.00', priceCurrency: 'USD' });

    // Explore: the section links the post, and lists its gear as an ItemList.
    await page.goto(url(`/explore/sleeping-pad?brand=${tag}`));
    await expect(page.getByTestId('explore-from-blog')).toContainText(`Lightest pads ${tag}`);
    const exLd = JSON.parse(await page.locator('head script[type="application/ld+json"]').textContent() || '[]');
    expect(exLd.find((x: any) => x['@type'] === 'BreadcrumbList')).toBeTruthy();

    // The data checks answer.
    const checks = await (await o.request.get(url('/api/admin/blog/data-checks'))).json();
    expect(checks.weights).toEqual(expect.objectContaining({ items3: expect.any(Number), community: expect.any(Number) }));
    expect(checks.prices).toEqual(expect.objectContaining({ priced: expect.any(Number), tracked: expect.any(Number), dropped: expect.any(Number) }));
    await o.goto(url('/owner/blog'));
    await expect(o.getByTestId('blog-data-checks')).toContainText('Claimed vs actual');

    // A post with only words: no disclosure.
    const plain = (await (await o.request.post(url('/api/admin/blog'), { data: { title: `Just words ${tag}` } })).json()).post;
    await o.request.put(url(`/api/admin/blog/${plain.id}`), { data: { content: doc(p('Only words here.')), status: 'published' } });
    await page.goto(url(`/blog/just-words-${tag}`));
    await expect(page.getByTestId('post-title')).toBeVisible();
    await expect(page.getByTestId('post-disclosure')).toHaveCount(0);
    await o.context().close();
});
