import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
    cleanContent, renderContent, safeHref, ourImage, youTubeVideoId, gearLink, gearIds, plainText, readingMinutes, firstImage,
} from '../../server/blog-content.js';
import { cleanPost, slugify, tagSlug, excerptOf, gearCardHtml } from '../../server/blog.js';

const doc = (...content) => ({ type: 'doc', content });
const p = (...content) => ({ type: 'paragraph', content });
const txt = (text, marks) => (marks ? { type: 'text', text, marks } : { type: 'text', text });
const IMG = '/userimages/ab/0123456789abcdef/fedcba9876543210.webp';
const G1 = '11111111-2222-4333-8444-555555555555';
const G2 = '66666666-7777-4888-8999-aaaaaaaaaaaa';

describe('Blog content: only what the blog allows is kept', () => {
    test('text is escaped, never HTML', () => {
        const html = renderContent(cleanContent(doc(p(txt('<script>alert(1)</script> & "quotes"')))));
        assert.equal(html, '<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;</p>');
    });

    test('unknown nodes, marks and attributes are dropped', () => {
        const clean = cleanContent(doc(
            { type: 'iframe', attrs: { src: 'https://evil.example' } },
            { type: 'paragraph', attrs: { style: 'color:red', onclick: 'x()' }, content: [txt('hi', [{ type: 'bold' }, { type: 'textStyle', attrs: { color: 'red' } }])] },
            { type: 'heading', attrs: { level: 1 }, content: [txt('Title')] },
        ));
        assert.deepEqual(clean, doc(
            { type: 'paragraph', content: [txt('hi', [{ type: 'bold' }])] },
            { type: 'heading', attrs: { level: 2 }, content: [txt('Title')] },
        ));
    });

    test('links: http(s), mailto and paths here; nothing else', () => {
        assert.equal(safeHref('https://example.com/a?b=1'), 'https://example.com/a?b=1');
        assert.equal(safeHref('/explore/pack'), '/explore/pack');
        assert.equal(safeHref('mailto:hi@example.com'), 'mailto:hi@example.com');
        for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', '//evil.example', 'vbscript:x', ' ']) assert.equal(safeHref(bad), '', bad);
        const html = renderContent(cleanContent(doc(p(
            txt('out', [{ type: 'link', attrs: { href: 'https://example.com' } }]),
            txt(' in', [{ type: 'link', attrs: { href: '/explore' } }]),
            txt(' bad', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]),
        ))));
        assert.equal(html, '<p><a href="https://example.com/" target="_blank" rel="noopener">out</a><a href="/explore"> in</a> bad</p>');
    });

    test('pictures: our own uploads only, with alt text and a caption', () => {
        assert.equal(ourImage(IMG), IMG);
        assert.equal(ourImage(`https://waymarkgear.com${IMG}`), IMG);
        assert.equal(ourImage('https://evil.example/x.png'), '');
        assert.equal(ourImage('/userimages/../../etc/passwd'), '');
        const clean = cleanContent(doc({ type: 'image', attrs: { src: IMG, alt: 'A tent "pitched"', caption: 'At camp', onerror: 'x' } }, { type: 'image', attrs: { src: 'https://evil.example/x.png' } }));
        assert.equal(clean.content.length, 1);
        const html = renderContent(clean);
        assert.match(html, /<img src="\/userimages\/ab\/0123456789abcdef\/fedcba9876543210\.webp" srcset="[^"]+_m\.webp 800w, [^"]+\.webp 1600w"/);
        assert.match(html, /alt="A tent &quot;pitched&quot;"/);
        assert.match(html, /<figcaption>At camp<\/figcaption>/);
        assert.doesNotMatch(html, /onerror/);
    });

    test('YouTube: any link or id, played from youtube-nocookie.com', () => {
        for (const link of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=1', 'dQw4w9WgXcQ']) {
            assert.equal(youTubeVideoId(link), 'dQw4w9WgXcQ', link);
        }
        assert.equal(youTubeVideoId('https://evil.example/watch?v=dQw4w9WgXcQ'), '');
        assert.equal(youTubeVideoId('"><script>'), '');
        const html = renderContent(cleanContent(doc({ type: 'youtube', attrs: { videoId: 'dQw4w9WgXcQ', caption: 'Pitching it' } })));
        assert.match(html, /<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ" title="Pitching it" loading="lazy"/);
        assert.equal(cleanContent(doc({ type: 'youtube', attrs: { videoId: 'nope' } })).content.length, 0);
    });

    test('gear links: a gear page is one card, a comparison up to four', () => {
        assert.deepEqual(gearLink(`/g/${G1}`), { ids: [G1], mode: 'item' });
        assert.deepEqual(gearLink(`https://waymarkgear.com/g/${G1}`, ['waymarkgear.com']), { ids: [G1], mode: 'item' });
        assert.deepEqual(gearLink(`https://www.waymarkgear.com/compare?ids=${G1},${G2}`, ['waymarkgear.com']), { ids: [G1, G2], mode: 'compare' });
        assert.equal(gearLink(`https://other.example/g/${G1}`, ['waymarkgear.com']), null);
        assert.equal(gearLink('/explore/pack'), null);
        const clean = cleanContent(doc({ type: 'gearCard', attrs: { ids: [G1, G2, 'nope', G1] } }));
        assert.deepEqual(clean.content[0].attrs, { ids: [G1, G2], mode: 'compare' });
        assert.deepEqual(gearIds(clean), [G1, G2]);
        assert.equal(cleanContent(doc({ type: 'gearCard', attrs: { ids: ['x'] } })).content.length, 0);
    });

    test('lists, quotes, code and headings render; headings get anchors', () => {
        const html = renderContent(cleanContent(doc(
            { type: 'heading', attrs: { level: 2 }, content: [txt('Base weight')] },
            { type: 'heading', attrs: { level: 3 }, content: [txt('Base weight')] },
            { type: 'bulletList', content: [{ type: 'listItem', content: [p(txt('one'))] }] },
            { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [p(txt('three'))] }] },
            { type: 'blockquote', content: [p(txt('Hike your own hike'))] },
            { type: 'codeBlock', content: [txt('<b>')] },
            { type: 'horizontalRule' },
        )));
        assert.equal(html, '<h2 id="base-weight">Base weight</h2><h3 id="base-weight-2">Base weight</h3><ul><li><p>one</p></li></ul><ol start="3"><li><p>three</p></li></ol><blockquote><p>Hike your own hike</p></blockquote><pre><code>&lt;b&gt;</code></pre><hr>');
    });

    test('a runaway document is capped', () => {
        const big = doc(...Array.from({ length: 6000 }, () => p(txt('x'))));
        assert.ok(cleanContent(big).content.length <= 5000);
        let deep = p(txt('deep'));
        for (let i = 0; i < 40; i++) deep = { type: 'blockquote', content: [deep] };
        assert.doesNotThrow(() => renderContent(cleanContent(doc(deep))));
    });

    test('plain text, reading time and the first picture', () => {
        const d = cleanContent(doc(p(txt(Array.from({ length: 460 }, () => 'word').join(' '))), { type: 'image', attrs: { src: IMG } }));
        assert.equal(plainText(d).split(' ').length, 460);
        assert.equal(readingMinutes(d), 2);
        assert.equal(firstImage(d), IMG);
        assert.equal(readingMinutes(doc()), 1);
    });
});

describe('Blog posts: what the editor sends', () => {
    test('addresses and tags', () => {
        assert.equal(slugify('  The Big Three: Pack, Shelter & Sleep!  '), 'the-big-three-pack-shelter-and-sleep');
        assert.equal(slugify('Über-light Zelt'), 'uber-light-zelt');
        assert.equal(tagSlug('Gear Reviews'), 'gear-reviews');
        const clean = cleanPost({ tags: ['Gear Reviews', 'gear reviews', ' Shelters ', '', 'x'.repeat(80)] });
        assert.deepEqual(clean.tags, ['Gear Reviews', 'Shelters', 'x'.repeat(30)]);
    });

    test('only fields sent change; bad ones are refused', () => {
        assert.deepEqual(cleanPost({ title: '  A   title ' }), { title: 'A title' });
        assert.ok(cleanPost({ slug: '!!!' }).error);
        assert.ok(cleanPost({ status: 'live' }).error);
        assert.ok(cleanPost({ featureImage: 'https://evil.example/x.png' }).error);
        assert.equal(cleanPost({ featureImage: IMG }).feature_image, IMG);
        assert.equal(cleanPost({ featureImage: '' }).feature_image, '');
        assert.ok(cleanPost({ publishedAt: 'soon' }).error);
        assert.equal(cleanPost({ seoTitle: 'x'.repeat(100) }).seo_title.length, 70);
    });

    test('the excerpt, or the opening words', () => {
        assert.equal(excerptOf({ excerpt: 'Mine.', content: doc() }), 'Mine.');
        const long = cleanContent(doc(p(txt(Array.from({ length: 80 }, (_, i) => `w${i}`).join(' ')))));
        const ex = excerptOf({ excerpt: '', content: long });
        assert.ok(ex.length <= 201 && ex.endsWith('…'));
    });

    test('gear cards: one item, or a comparison with the lightest marked; names escaped', () => {
        const a = { id: G1, name: 'Tent <One>', brand: 'Acme', category: 'Tent', weightMg: 850000, price: 300, specs: {}, community: { weightMg: 850000, count: 12 }, imageUrl: IMG };
        const b = { id: G2, name: 'Tent Two', brand: 'Zed', category: 'Tent', weightMg: 700000, price: 0, specs: {} };
        const one = gearCardHtml([a], { system: 'metric' });
        assert.match(one, /href="\/g\/11111111-2222-4333-8444-555555555555"/);
        assert.match(one, /Tent &lt;One&gt;/);
        assert.match(one, /850 g/);
        assert.match(one, /Weighed by 12 hikers/);
        assert.match(one, /\$300/);
        const two = gearCardHtml([a, b], { system: 'metric' });
        assert.match(two, /data-testid="post-compare-card"/);
        assert.match(two, /href="\/compare\?ids=11111111-2222-4333-8444-555555555555,66666666-7777-4888-8999-aaaaaaaaaaaa"/);
        assert.match(two, /wgPostLightest">700 g/);
        assert.equal(gearCardHtml([]), '');
    });
});

describe('Blog content: live lists from an Explore link', () => {
    test('an Explore link on this site, filters and all; nothing else', async () => {
        const { exploreLink } = await import('../../client/utils/blog-links.js');
        assert.deepEqual(exploreLink('/explore/shelter?pitch=freestanding&sort=weight'), { href: '/explore/shelter?pitch=freestanding&sort=weight' });
        assert.deepEqual(exploreLink('https://waymarkgear.com/explore/pad?r_value_min=4', ['waymarkgear.com']), { href: '/explore/pad?r_value_min=4' });
        assert.deepEqual(exploreLink('/explore/water/'), { href: '/explore/water' });
        assert.equal(exploreLink('https://evil.example/explore/pad', ['waymarkgear.com']), null);
        assert.equal(exploreLink('/explore'), null);
        assert.equal(exploreLink('/explore/../admin'), null);
        assert.equal(exploreLink(`/explore/pad?x=${'a'.repeat(1200)}`), null);
    });

    test('kept with a 3–25 limit; shown by the server; counted as live data', async () => {
        const { gearLists, exploreSlugs, hasLiveData } = await import('../../server/blog-content.js');
        const clean = cleanContent(doc(
            { type: 'gearList', attrs: { href: '/explore/shelter?sort=weight', limit: 100 } },
            { type: 'gearList', attrs: { href: 'javascript:alert(1)' } },
            { type: 'gearList', attrs: { href: '/explore/pad', limit: 1 } },
        ));
        assert.deepEqual(gearLists(clean), [{ href: '/explore/shelter?sort=weight', limit: 25 }, { href: '/explore/pad', limit: 3 }]);
        assert.deepEqual(exploreSlugs(clean), ['shelter', 'pad']);
        assert.equal(hasLiveData(clean), true);
        assert.equal(hasLiveData(doc(p(txt('words')))), false);
        assert.equal(renderContent(clean, { gearList: (a) => `<list ${a.href}>` }), '<list /explore/shelter?sort=weight><list /explore/pad>');
    });

    test('the list table: rank, gear, weight, price, the specs filtered on; names escaped', async () => {
        const { gearListHtml } = await import('../../server/blog.js');
        const list = {
            title: 'Pads', href: '/explore/pad?sort=weight', sort: 'weight', filtered: ['r_value'], total: 14,
            items: [
                { id: G1, name: 'Pad <A>', brand: 'Acme', category: 'Sleeping Pad', weightMg: 340000, price: 199, specs: { r_value: 4.5 }, community: { weightMg: 340000, count: 11 } },
                { id: G2, name: 'Pad B', brand: 'Zed', category: 'Sleeping Pad', weightMg: 410000, price: null, specs: {} },
            ],
        };
        const html = gearListHtml(list, { system: 'metric' });
        assert.match(html, /2 of 14 matching · Lightest first/);
        assert.match(html, /Pad &lt;A&gt;/);
        assert.match(html, /<th scope="col">R-value<\/th>/);
        assert.match(html, /340 g/);
        assert.match(html, /href="\/explore\/pad\?sort=weight"[^>]*>See all 14 with these filters/);
        assert.equal(gearListHtml({ ...list, items: [] }), '');
    });
});
