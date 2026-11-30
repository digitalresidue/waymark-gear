// The blog: posts the owner and admins write (client/views/owner-blog.vue),
// read by everyone at /blog (server/views.js renders the pages).
//
// Content is the editor's document, cleaned on save and turned into HTML when
// shown (server/blog-content.js). Gear cards in a post (a pasted /g/ or
// /compare link) are filled with live catalog data each time: today's
// weight (members' own once they agree), price and photo.
//
// A post is public once published and its date has come (a later date
// schedules it). Renaming a public post keeps its old address, which
// redirects (old_slugs).

import express from 'express';
import fs from 'node:fs';
import formidable from 'formidable';

import knex from './db.js';
import { authenticateAdmin } from './auth.js';
import { logWithRequest } from './log.js';
import { sniffImage, storeBlogImage, thumbnailUrl } from './images.js';
import { search as catalogSearch } from './catalog.js';
import { cleanContent, renderContent, gearIds, gearLists, exploreSlugs, plainText, readingMinutes, firstImage, ourImage } from './blog-content.js';
import { exploreList } from './explore-data.js';
import { exploreLink as exploreLinkOf } from '../client/utils/blog-links.js';
import { escapeHtml as e } from '../client/utils/i18n.js';
import { formatWeightG } from '../client/utils/explore.js';
import { specRows, specTypeFor, formatSpec, SPEC_FIELDS } from '../client/utils/gear-specs.js';

const router = express.Router();

export const PAGE_SIZE = 9;
const LIMITS = { title: 140, excerpt: 300, slug: 80, alt: 200, seoTitle: 70, seoDescription: 160, tag: 30, tags: 8 };
const IMAGE_BYTES = 12 * 1024 * 1024;

export function slugify(text) {
    return String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, LIMITS.slug)
        .replace(/-+$/, '');
}

/** A tag as written ("Gear Reviews") and its address ("gear-reviews"). */
export const tagSlug = (tag) => slugify(tag).slice(0, 40);

function cleanTags(raw) {
    const list = Array.isArray(raw) ? raw : String(raw || '').split(',');
    const out = [];
    for (const t of list) {
        const tag = String(t || '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.tag);
        if (tag && tagSlug(tag) && !out.some((x) => tagSlug(x) === tagSlug(tag))) out.push(tag);
        if (out.length >= LIMITS.tags) break;
    }
    return out;
}

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * What the editor sent, as columns, or { error }. Only the fields sent
 * change (autosave sends what changed).
 */
export function cleanPost(input = {}) {
    const out = {};
    if ('title' in input) out.title = text(input.title, LIMITS.title);
    if ('excerpt' in input) out.excerpt = text(input.excerpt, LIMITS.excerpt);
    if ('content' in input) {
        out.content = cleanContent(input.content);
        // What it shows from the catalog: for "Featured in" and Explore's "From the blog".
        out.gear_ids = gearIds(out.content);
        out.explore_slugs = exploreSlugs(out.content);
    }
    if ('featureImage' in input) {
        const img = ourImage(input.featureImage);
        if (input.featureImage && !img) return { error: 'Upload the featured image here.' };
        out.feature_image = img;
    }
    if ('featureAlt' in input) out.feature_alt = text(input.featureAlt, LIMITS.alt);
    if ('tags' in input) out.tags = cleanTags(input.tags);
    if ('seoTitle' in input) out.seo_title = text(input.seoTitle, LIMITS.seoTitle);
    if ('seoDescription' in input) out.seo_description = text(input.seoDescription, LIMITS.seoDescription);
    if ('slug' in input) {
        const slug = slugify(input.slug);
        if (!slug) return { error: 'The address needs letters or numbers.' };
        out.slug = slug;
    }
    if ('status' in input) {
        if (!['draft', 'published'].includes(input.status)) return { error: 'Unknown status.' };
        out.status = input.status;
    }
    if ('publishedAt' in input) {
        if (input.publishedAt === null || input.publishedAt === '') out.published_at = null;
        else {
            const d = new Date(input.publishedAt);
            if (Number.isNaN(d.getTime())) return { error: 'That publish date isn\'t a date.' };
            out.published_at = d.toISOString();
        }
    }
    return out;
}

// ---- reading posts --------------------------------------------------------------

const isPublic = (q) => q.where('blog_posts.status', 'published').where('blog_posts.published_at', '<=', knex.fn.now());

const withAuthor = (q) => q.leftJoin('users', 'users.user_id', 'blog_posts.author_id')
    .select('blog_posts.*', 'users.username as author_username', 'users.display_name as author_name', 'users.avatar_url as author_avatar', 'users.profile_hidden as author_hidden');

/** For the editor and API: every field, by the editor's names. */
export function toEditor(row) {
    return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        excerpt: row.excerpt,
        content: row.content,
        featureImage: row.feature_image,
        featureAlt: row.feature_alt,
        tags: row.tags || [],
        status: row.status,
        publishedAt: row.published_at,
        seoTitle: row.seo_title,
        seoDescription: row.seo_description,
        updatedAt: row.updated_at,
        createdAt: row.created_at,
        // Public now, scheduled for later, or a draft.
        state: row.status !== 'published' ? 'draft' : new Date(row.published_at) > new Date() ? 'scheduled' : 'published',
    };
}

/** A post's card: for /blog, tag pages and "more posts". */
export function cardOf(row) {
    const image = row.feature_image || firstImage(row.content);
    return {
        slug: row.slug,
        title: row.title || 'Untitled',
        excerpt: excerptOf(row),
        image: image ? image.replace(/(?:_m)?\.webp$/, '_m.webp') : '',
        imageAlt: row.feature_alt || '',
        tag: (row.tags || [])[0] || '',
        tagSlug: tagSlug((row.tags || [])[0] || ''),
        tagTone: toneOf((row.tags || [])[0] || ''),
        date: row.published_at,
        minutes: readingMinutes(row.content),
        author: authorOf(row),
    };
}

/** The excerpt, or the post's opening words when there isn't one. */
export function excerptOf(row) {
    if (row.excerpt) return row.excerpt;
    const words = plainText(row.content).replace(/\s+/g, ' ').trim();
    if (words.length <= 200) return words;
    return `${words.slice(0, 200).replace(/\s+\S*$/, '')}…`;
}

function authorOf(row) {
    if (!row.author_username) return null;
    return {
        name: row.author_name || row.author_username,
        username: row.author_username,
        // A hidden profile isn't linked.
        url: row.author_hidden ? '' : `/@${row.author_username}`,
        avatar: row.author_avatar || '',
        initial: (row.author_name || row.author_username).trim().charAt(0).toUpperCase(),
    };
}

// Tags get one of a few soft colours, the same one every time.
const TONES = 5;
export function toneOf(tag) {
    let h = 0;
    for (const c of tagSlug(tag)) h = (h * 31 + c.charCodeAt(0)) % 997;
    return h % TONES;
}

/** Public posts, newest first: { posts, total }. */
export async function listPublic({ tag = '', page = 1, perPage = PAGE_SIZE, offset = null } = {}) {
    const base = knex('blog_posts').modify(isPublic);
    if (tag) {
        // Every spelling of the tag ("Gear Reviews", "gear reviews").
        const spellings = await tagSpellings(tag);
        if (!spellings.length) return { posts: [], total: 0 };
        base.whereRaw('blog_posts.tags && ?::text[]', [spellings]);
    }
    const [{ count }] = await base.clone().count({ count: '*' });
    const rows = await base.clone().modify(withAuthor).orderBy('blog_posts.published_at', 'desc')
        .limit(perPage).offset(offset ?? (page - 1) * perPage);
    return { posts: rows, total: Number(count) };
}

async function tagSpellings(slug) {
    const rows = await knex('blog_posts').modify(isPublic).distinct(knex.raw('unnest(tags) as tag'));
    return rows.map((r) => r.tag).filter((t) => tagSlug(t) === slug);
}

/** Every tag on a public post, most used first. */
export async function publicTags() {
    const rows = await knex('blog_posts').modify(isPublic).select(knex.raw('unnest(tags) as tag'));
    const counts = new Map();
    for (const { tag } of rows) {
        const key = tagSlug(tag);
        if (!key) continue;
        const c = counts.get(key) || { tag, slug: key, count: 0 };
        c.count++;
        counts.set(key, c);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** A public post by address: { post } or { redirect } (an old address), or null. */
export async function findPublic(slug) {
    const post = await knex('blog_posts').modify(isPublic).modify(withAuthor).where('blog_posts.slug', slug).first();
    if (post) return { post };
    const moved = await knex('blog_posts').modify(isPublic).whereRaw('? = any(old_slugs)', [slug]).first('slug');
    return moved ? { redirect: moved.slug } : null;
}

/** Any post, public or not, for the owner's preview. */
export async function findForPreview(id) {
    return knex('blog_posts').modify(withAuthor).where('blog_posts.id', id).first();
}

/** How many words the post has. */
export const wordCount = (doc) => plainText(doc).split(/\s+/).filter(Boolean).length;

/** Up to n other public posts (rows), sharing a tag first. */
export async function morePosts(post, n = 3) {
    const rows = await knex('blog_posts').modify(isPublic).modify(withAuthor).whereNot('blog_posts.id', post.id)
        .orderByRaw('(blog_posts.tags && ?::text[]) desc, blog_posts.published_at desc', [post.tags || []])
        .limit(n);
    return rows;
}

// ---- posts and the gear they show ----------------------------------------------

// What a post's gear lists show right now, and when that gear last changed,
// kept a few minutes: gear pages ask on every view.
const LIST_TTL_MS = 10 * 60 * 1000;
const listCache = new Map();
async function listedNow(post) {
    const key = `${post.id}|${new Date(post.updated_at).getTime()}`;
    const hit = listCache.get(key);
    if (hit && Date.now() - hit.at < LIST_TTL_MS) return hit;
    const ids = new Set();
    let changed = 0;
    for (const l of gearLists(post.content)) {
        const list = await exploreList(l.href, { limit: l.limit });
        for (const i of (list && list.items) || []) {
            ids.add(i.id);
            changed = Math.max(changed, new Date(i.updatedAt).getTime() || 0);
        }
    }
    const out = { at: Date.now(), ids, changed };
    for (const k of listCache.keys()) if (k.startsWith(`${post.id}|`)) listCache.delete(k);
    listCache.set(key, out);
    return out;
}

/**
 * Public posts that show this catalog item, newest first: in a gear card,
 * or in a gear list it's on today. For the gear page's "Featured in".
 */
export async function featuredIn(catalogId, n = 4) {
    const carded = await knex('blog_posts').modify(isPublic).modify(withAuthor)
        .whereRaw('blog_posts.gear_ids @> ARRAY[?]::uuid[]', [catalogId]).orderBy('blog_posts.published_at', 'desc').limit(n);
    const listing = await knex('blog_posts').modify(isPublic).modify(withAuthor)
        .whereRaw("blog_posts.explore_slugs <> '{}'").whereNotIn('blog_posts.id', carded.map((p) => p.id))
        .orderBy('blog_posts.published_at', 'desc').limit(50);
    const listed = [];
    for (const p of listing) if ((await listedNow(p)).ids.has(catalogId)) listed.push(p);
    return [...carded, ...listed].sort((a, b) => new Date(b.published_at) - new Date(a.published_at)).slice(0, n);
}

/** Public posts built on an Explore section's lists ('shelter', 'tent'...). */
export async function postsForSections(slugs, n = 3) {
    const list = [...new Set(slugs.filter(Boolean))];
    if (!list.length) return [];
    return knex('blog_posts').modify(isPublic).modify(withAuthor)
        .whereRaw('blog_posts.explore_slugs && ?::text[]', [list]).orderBy('blog_posts.published_at', 'desc').limit(n);
}

/**
 * When the post last changed, counting the catalog gear it shows: the later
 * of its own edit and its gear's. For the sitemap's lastmod.
 */
export async function lastChanged(post) {
    let t = new Date(post.updated_at).getTime();
    if ((post.gear_ids || []).length) {
        const [{ max }] = await knex('catalog_items').whereIn('id', post.gear_ids).max({ max: 'updated_at' });
        if (max) t = Math.max(t, new Date(max).getTime());
    }
    if ((post.explore_slugs || []).length) t = Math.max(t, (await listedNow(post)).changed);
    return new Date(t);
}

// ---- gear cards ------------------------------------------------------------------

/**
 * The post's HTML, with each gear card filled in from the catalog. Gear no
 * longer in the catalog drops out of its card (a card with none goes).
 */
export async function postHtml(doc, opts = {}) {
    return (await renderPost(doc, opts)).html;
}

/**
 * The post, shown: { html, lists, dataUpdatedAt, disclose }.
 *   lists: each gear list's title, link and items (for ItemList data).
 *   dataUpdatedAt: when the catalog gear it shows last changed (null when
 *     it shows none): the post's "Updated" date follows its data.
 *   disclose: it shows catalog gear (whose pages have Buy links) or links
 *     to a shop through /go/, so it says that links may earn a commission.
 */
export async function renderPost(doc, { system = null, t = (k, v, fallback) => fallback } = {}) {
    const ids = gearIds(doc);
    const gear = new Map();
    if (ids.length) {
        const { items } = await catalogSearch({ ids, status: 'published', limit: 100 });
        for (const i of items) gear.set(i.id, i);
    }
    const lists = new Map();
    for (const l of gearLists(doc)) {
        const key = `${l.href}|${l.limit}`;
        if (!lists.has(key)) lists.set(key, await exploreList(l.href, { limit: l.limit }));
    }
    const shown = [...gear.values(), ...[...lists.values()].filter(Boolean).flatMap((l) => l.items)];
    const changed = shown.map((i) => new Date(i.updatedAt).getTime()).filter(Number.isFinite);
    const html = renderContent(doc, {
        gearCard: (attrs) => gearCardHtml(attrs.ids.map((id) => gear.get(id)).filter(Boolean), { system, t }),
        gearList: (attrs) => gearListHtml(lists.get(`${attrs.href}|${attrs.limit}`), { system, t }),
    });
    return {
        html,
        lists: [...lists.values()].filter((l) => l && l.items.length),
        dataUpdatedAt: changed.length ? new Date(Math.max(...changed)) : null,
        disclose: shown.length > 0 || /href="\/go\//.test(html),
    };
}

/**
 * A live list (an Explore filter, server/explore-data.js) as a table: the
 * gear, its weight (members' own once they agree) and price, and the specs
 * the list filters on. '' when nothing matches today.
 */
export function gearListHtml(list, { system = null, t = (k, v, fallback) => fallback } = {}) {
    if (!list || !list.items.length) return '';
    // The specs the list is about: what it filters on, else the type's first two.
    const type = specTypeFor(list.items[0].category);
    const cols = (list.filtered.length ? list.filtered : ((type && type.fields) || []))
        .filter((k) => list.items.some((i) => i.specs && i.specs[k] !== undefined && i.specs[k] !== null)).slice(0, 2);
    const sortText = t(`explore.sort.${list.sort}`, {}, { weight: 'Lightest first', price: 'Price, low to high', rating: 'Top rated', name: 'Name' }[list.sort]);
    const weighed = (i) => (i.community && i.community.weightMg ? `<span class="wgPostListWeighed" title="${e(t('gear.weighedBy', { count: i.community.count }, `Weighed by ${i.community.count} hikers`))}">✓</span>` : '');
    const rows = list.items.map((i, n) => `<tr>
<td class="wgPostListRank">${n + 1}</td>
<td><a class="wgPostListGear" href="/g/${e(i.id)}">${i.imageUrl ? `<img src="${e(i.imageUrl)}" alt="" loading="lazy" decoding="async">` : `<span class="wgPostListNoPhoto" aria-hidden="true">${e((i.name || '?').trim().charAt(0).toUpperCase())}</span>`}<span><span class="wgPostGearBrand">${e(i.brand || '')}</span><span class="wgPostListName">${e(i.name)}</span></span></a></td>
<td class="wgMono wgPostListNum">${e(weightOf(i, system))}${weighed(i)}</td>
<td class="wgPostListNum">${e(priceOf(i) || '—')}</td>
${cols.map((k) => `<td>${e(i.specs && i.specs[k] !== undefined && i.specs[k] !== null ? formatSpec(k, i.specs[k], system) : '—')}</td>`).join('')}
</tr>`).join('\n');
    return `<section class="wgPostList" data-testid="post-gear-list">
<header class="wgPostListHead"><span class="wgPostListLive">${e(t('blog.liveList', {}, 'Live from the catalog'))}</span><span class="wgMuted">${e(t('blog.listCount', { shown: list.items.length, total: list.total }, `${list.items.length} of ${list.total} matching`))} · ${e(sortText)}</span></header>
<div class="wgPostListScroll"><table class="wgPostListTable">
<thead><tr><th scope="col"><span class="wgVisuallyHidden">#</span></th><th scope="col">${e(t('blog.colGear', {}, 'Gear'))}</th><th scope="col">${e(t('blog.colWeight', {}, 'Weight'))}</th><th scope="col">${e(t('blog.colPrice', {}, 'Price'))}</th>${cols.map((k) => `<th scope="col">${e(t(`spec.${k}`, {}, SPEC_FIELDS[k].label))}</th>`).join('')}</tr></thead>
<tbody>
${rows}
</tbody></table></div>
<a class="wgPostCompareCta" href="${e(list.href)}" data-testid="post-gear-list-all">${e(t('blog.seeAll', { count: list.total }, `See all ${list.total} with these filters`))} →</a>
</section>`;
}

const weightOf = (i, system) => formatWeightG(i.weightMg / 1000, system);
const priceOf = (i) => (i.price ? `${i.currency && i.currency !== 'USD' ? `${i.currency} ` : '$'}${Number(i.price).toFixed(Number(i.price) % 1 ? 2 : 0)}` : '');
const photoOf = (i) => i.imageUrl || '';

/** One item's card, or two to four side by side. */
export function gearCardHtml(items, { system = null, t = (k, v, fallback) => fallback } = {}) {
    if (!items.length) return '';
    const weighed = (i) => (i.community && i.community.weightMg
        ? `<span class="wgPostGearWeighed">✓ ${e(t('gear.weighedBy', { count: i.community.count }, `Weighed by ${i.community.count} hikers`))}</span>`
        : '');
    const photo = (i, cls) => (photoOf(i)
        ? `<img class="${cls}" src="${e(photoOf(i))}" alt="" loading="lazy" decoding="async">`
        : `<span class="${cls} wgPostGearNoPhoto" aria-hidden="true">${e((i.name || '?').trim().charAt(0).toUpperCase())}</span>`);
    if (items.length === 1) {
        const i = items[0];
        const specs = specRows(i.category, i.specs, system).slice(0, 4);
        return `<aside class="wgPostGear" data-testid="post-gear-card">
<a class="wgPostGearLink" href="/g/${e(i.id)}">
${photo(i, 'wgPostGearPhoto')}
<span class="wgPostGearBody">
<span class="wgPostGearBrand">${e(i.brand || i.category || '')}</span>
<span class="wgPostGearName">${e(i.name)}</span>
<span class="wgPostGearStats"><b class="wgMono" data-testid="post-gear-weight">${e(weightOf(i, system))}</b>${priceOf(i) ? `<span>${e(priceOf(i))}</span>` : ''}${weighed(i)}</span>
${specs.length ? `<span class="wgPostGearSpecs">${specs.map((s) => `<span><i>${e(t(`spec.${s.key}`, {}, s.label))}</i> ${e(s.text)}</span>`).join('')}</span>` : ''}
</span>
<span class="wgPostGearCta">${e(t('blog.seeGear', {}, 'See the gear'))} →</span>
</a>
</aside>`;
    }
    const lightest = Math.min(...items.map((i) => i.weightMg || Infinity));
    const ids = items.map((i) => i.id).join(',');
    return `<aside class="wgPostCompare" data-testid="post-compare-card">
<div class="wgPostCompareGrid" style="--cols: ${items.length}">
${items.map((i) => `<a class="wgPostCompareItem" href="/g/${e(i.id)}">
${photo(i, 'wgPostComparePhoto')}
<span class="wgPostGearBrand">${e(i.brand || '')}</span>
<span class="wgPostGearName">${e(i.name)}</span>
<b class="wgMono${i.weightMg === lightest ? ' wgPostLightest' : ''}">${e(weightOf(i, system))}${i.weightMg === lightest ? ` <span class="wgPostLightestTag">${e(t('blog.lightest', {}, 'lightest'))}</span>` : ''}</b>
${priceOf(i) ? `<span class="wgPostComparePrice">${e(priceOf(i))}</span>` : ''}
${weighed(i)}
</a>`).join('\n')}
</div>
<a class="wgPostCompareCta" href="/compare?ids=${e(ids)}">${e(t('blog.compareAll', {}, 'Compare them side by side'))} →</a>
</aside>`;
}

// ---- the owner's editor --------------------------------------------------------

const admin = (handler) => (req, res) => authenticateAdmin(req, res, async (req, res, user) => {
    try {
        await handler(req, res, user);
    } catch (err) {
        logWithRequest(req, { message: 'blog api error', url: req.originalUrl, err });
        if (!res.headersSent) res.status(500).json({ message: 'An error occurred.' });
    }
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// An address no other post has (or had): "my-post", "my-post-2"...
async function freeSlug(base, exceptId = null) {
    const root = slugify(base) || 'post';
    for (let n = 1; n < 500; n++) {
        const slug = n === 1 ? root : `${root.slice(0, LIMITS.slug - 4)}-${n}`;
        const taken = await knex('blog_posts').where((q) => q.where('slug', slug).orWhereRaw('? = any(old_slugs)', [slug]))
            .modify((q) => { if (exceptId) q.whereNot('id', exceptId); }).first('id');
        if (!taken) return slug;
    }
    return `${root.slice(0, 60)}-${Date.now().toString(36)}`;
}

// Published, unpublished or renamed: the sitemap should know (soon).
let onChange = () => {};
export function onPublicChange(fn) {
    onChange = fn;
}

router.get('/api/admin/blog', admin(async (req, res) => {
    const rows = await knex('blog_posts').orderByRaw('coalesce(published_at, updated_at) desc').limit(500);
    res.json({ posts: rows.map((r) => ({ ...toEditor(r), content: undefined, words: plainText(r.content).split(/\s+/).filter(Boolean).length })) });
}));

router.post('/api/admin/blog', admin(async (req, res, user) => {
    const clean = cleanPost(req.body || {});
    if (clean.error) return res.status(400).json({ message: clean.error });
    const slug = await freeSlug(clean.slug || clean.title || 'untitled');
    const [row] = await knex('blog_posts').insert({ ...clean, slug, author_id: user.user_id, status: 'draft', published_at: null }).returning('*');
    res.status(201).json({ post: toEditor(row) });
}));

// A gear link pasted in the editor: the card's catalog items, so the editor
// can show it. Public data only.
router.get('/api/admin/blog/gear', admin(async (req, res) => {
    const ids = String(req.query.ids || '').split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s)).slice(0, 4);
    if (!ids.length) return res.json({ items: [] });
    const { items } = await catalogSearch({ ids, status: 'published', limit: 4 });
    const byId = new Map(items.map((i) => [i.id, i]));
    res.json({
        items: ids.map((id) => byId.get(id)).filter(Boolean).map((i) => ({
            id: i.id, name: i.name, brand: i.brand, category: i.category, weightMg: i.weightMg, imageUrl: thumbnailUrl(i.imageUrl || ''), community: i.community && i.community.weightMg ? i.community : null, price: i.price,
        })),
    });
}));

// Before promising a data post: is there enough data? Weigh-ins (members'
// own weights for catalog gear, server/community-weights.js) for "claimed
// vs actual", and price history for "price watch".
router.get('/api/admin/blog/data-checks', admin(async (req, res) => {
    const { rows: [w] } = await knex.raw(`
        with per_item as (
            select g.catalog_id, count(distinct g.user_id)::int as people,
                   percentile_cont(0.5) within group (order by g.weight_mg) as median_mg
            from gear_items g
            where g.weight_own and not g.wishlist and g.catalog_id is not null and g.weight_mg > 0
            group by g.catalog_id
        )
        select count(*)::int as items,
               coalesce(sum(p.people), 0)::int as weigh_ins,
               count(*) filter (where p.people >= 3)::int as items3,
               count(*) filter (where p.people >= 10)::int as items10,
               count(*) filter (where p.people >= 3 and c.weight_mg > 0 and abs(p.median_mg - c.weight_mg) / c.weight_mg >= 0.05)::int as differ3,
               count(*) filter (where p.people >= 3 and c.weight_mg > 0 and p.median_mg > c.weight_mg * 1.05)::int as heavier3
        from per_item p join catalog_items c on c.id = p.catalog_id and c.status = 'published'
    `);
    const [{ ready }] = await knex('catalog_items').where({ status: 'published' }).whereNotNull('community_weight_mg').count({ ready: '*' });
    const { rows: [p] } = await knex.raw(`
        with h as (
            select catalog_id, count(*) as points,
                   (array_agg(price order by recorded_at desc))[1] as latest,
                   max(price) filter (where recorded_at > now() - interval '90 days') as high90
            from catalog_price_history group by catalog_id
        )
        select count(*) filter (where points >= 2)::int as tracked,
               count(*) filter (where points >= 2 and latest < high90 * 0.95)::int as dropped
        from h join catalog_items c on c.id = h.catalog_id and c.status = 'published'
    `);
    const [{ priced }] = await knex('catalog_items').where({ status: 'published' }).where('price', '>', 0).count({ priced: '*' });
    res.json({
        weights: { items: w.items, weighIns: w.weigh_ins, items3: w.items3, items10: w.items10, differ3: w.differ3, heavier3: w.heavier3, community: Number(ready) },
        prices: { priced: Number(priced), tracked: p.tracked, dropped: p.dropped },
    });
}));

// A gear list in the editor: what the Explore link shows today.
router.get('/api/admin/blog/list', admin(async (req, res) => {
    const link = exploreLinkOf(req.query.href);
    if (!link) return res.status(400).json({ message: 'That isn\'t a link to Explore on Waymark Gear.' });
    const list = await exploreList(link.href, { limit: Math.max(3, Math.min(25, Number(req.query.limit) || 10)) });
    if (!list) return res.status(404).json({ message: 'That Explore section doesn\'t exist.' });
    res.json({
        title: list.title,
        href: list.href,
        sort: list.sort,
        total: list.total,
        items: list.items.map((i) => ({ id: i.id, name: i.name, brand: i.brand, weightMg: i.weightMg, price: i.price, imageUrl: thumbnailUrl(i.imageUrl || '') })),
    });
}));

router.get('/api/admin/blog/:id', admin(async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ message: 'No such post.' });
    const row = await knex('blog_posts').where({ id: req.params.id }).first();
    if (!row) return res.status(404).json({ message: 'No such post.' });
    res.json({ post: toEditor(row) });
}));

router.put('/api/admin/blog/:id', admin(async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ message: 'No such post.' });
    const row = await knex('blog_posts').where({ id: req.params.id }).first();
    if (!row) return res.status(404).json({ message: 'No such post.' });
    const clean = cleanPost(req.body || {});
    if (clean.error) return res.status(400).json({ message: clean.error });
    const wasPublic = row.status === 'published';
    // Until it's first published, the address follows the title, unless
    // the writer has chosen one.
    const autoSlug = !row.published_at && (row.slug === slugify(row.title) || /^untitled(-\d+)?$/.test(row.slug));
    if (clean.title && !clean.slug && autoSlug && slugify(clean.title) !== row.slug) clean.slug = await freeSlug(clean.title, row.id);
    if (clean.slug && clean.slug !== row.slug) {
        const taken = await knex('blog_posts').whereNot('id', row.id)
            .where((q) => q.where('slug', clean.slug).orWhereRaw('? = any(old_slugs)', [clean.slug])).first('id');
        if (taken) return res.status(409).json({ message: 'Another post has that address.' });
        // Its old address keeps working once people may have it.
        if (wasPublic) clean.old_slugs = [...new Set([...(row.old_slugs || []), row.slug])].filter((s) => s !== clean.slug).slice(-20);
    }
    // Publishing with no date: now.
    if (clean.status === 'published' && !row.published_at && !clean.published_at) clean.published_at = new Date().toISOString();
    if (clean.status === 'published' && !(clean.title ?? row.title)) return res.status(400).json({ message: 'Give the post a title before publishing.' });
    const [saved] = await knex('blog_posts').where({ id: row.id }).update({ ...clean, updated_at: knex.fn.now() }).returning('*');
    if (wasPublic || saved.status === 'published') onChange();
    res.json({ post: toEditor(saved) });
}));

router.delete('/api/admin/blog/:id', admin(async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ message: 'No such post.' });
    const n = await knex('blog_posts').where({ id: req.params.id }).del();
    if (!n) return res.status(404).json({ message: 'No such post.' });
    onChange();
    res.json({ ok: true });
}));

// Pictures for posts: kept at up to 1600px wide, with an 800px copy for cards
// and phones (server/images.js storeBlogImage).
router.post('/api/admin/blog/image', admin(async (req, res) => {
    const form = formidable({ maxFileSize: IMAGE_BYTES, maxFiles: 1 });
    let files;
    try {
        [, files] = await form.parse(req);
    } catch (err) {
        const big = err && (err.httpCode === 413 || /maxFileSize/.test(String(err.message)));
        return res.status(big ? 413 : 400).json({ message: big ? 'That picture is too large (12 MB max).' : 'That upload didn\'t work.' });
    }
    const file = files && files.image && files.image[0];
    if (!file) return res.status(400).json({ message: 'No picture was sent.' });
    try {
        const buf = fs.readFileSync(file.filepath);
        const sniffed = sniffImage(buf);
        if (!sniffed) return res.status(400).json({ message: 'That isn\'t a JPEG, PNG or WebP picture.' });
        const { imageUrl } = await storeBlogImage(file.filepath, buf, sniffed.width);
        res.json({ url: imageUrl, medium: imageUrl.replace(/\.webp$/, '_m.webp') });
    } finally {
        fs.rmSync(file.filepath, { force: true });
    }
}));

export default router;
