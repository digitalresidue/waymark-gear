import path from 'path';
import fs from 'fs';
import express from 'express';
import Mustache from 'mustache';
import { Marked } from 'marked';
import { analyticsMeta, applyAnalyticsBlocks } from './analytics.js';
import { thumbnailUrl } from './images.js';
import config from 'config';
import { logWithRequest, logger } from './log.js';
import weightUtils from '../client/utils/weight.js';
import { specRows, specTypeFor, compareSpecRows } from '../client/utils/gear-specs.js';
import { unitFor } from '../client/utils/units.js';
import { marked, isSafeHref } from '../client/utils/markdown.js';
import { Library } from '../client/dataTypes.js';
import { listToCsv } from './csv.js';
import { applyCatalog } from './catalog.js';
import { libraryForExternalId } from './library-store.js';
import { WEIGHT_CLASSES, weightClassFor } from './kits.js';
import knex from './db.js';
import { formatWeightMg } from '../client/utils/format.js';
import { publicProfile, publicGear } from './profiles.js';
import { youTubeId, TRIP_TYPE_LABELS } from '../client/utils/gear-meta.js';
import { listImage, listImageVersion, profileImage, profileImageVersion, trailImage, trailImageVersion } from './og.js';
import { cachedPage, storePage, sendCachedPage, NONCE_PLACEHOLDER } from './page-cache.js';
import { optionalUser } from './auth.js';
import { viewTrip, tripsOnProfile } from './trips.js';
import { reviewsFor, latestReviews } from './reviews.js';
import { getById as catalogItem, isUuid, search as catalogSearch, categories as catalogCategories, subtypes as catalogSubtypes, toApi as catalogToApi } from './catalog.js';
import {
    exploreIndex, resolveSection, parentOf, filterItem, facetsFor, readFilters, matchesFilters, sortItems, rangeLabel, formatWeightG, activeFilterCount, PARENTS, specAppliesLabel,
    chosenTypes, specShown, specTypes, withoutHiddenSpecs, brandCounts, brandKey, subtypesOf,
} from '../client/utils/explore.js';
const PARENT_SLUGS = new Set(PARENTS.map((p) => p.slug));
import { priceHistory } from './prices.js';
import * as trails from './trails.js';
import { badgesFor, buyOptions } from './shops.js';
import { publishedBrands, matchesBrand } from './brands.js';
import { ensureSitemap, sitemapFile } from './sitemap.js';
import { GEAR_TYPES, GEAR_TYPE_IDS, gearTypeLabel } from '../client/brand-types.js';
import { WEIGHT_TERMS } from '../client/utils/weight-terms.js';
import { PACK_FEATURES, DIRECTIONS } from '../client/utils/trails.js';
import { ratingsFor } from './reviews.js';
import { ratingFor } from './ratings.js';
import { RATING_WORDS } from '../client/utils/ratings.js';
import { renderPage } from './site-chrome.js';
import { localizeHtml, currentT, currentUnits } from './i18n.js';
import { escapeHtml } from '../client/utils/i18n.js';
import * as blog from './blog.js';
import { isAdmin } from './auth.js';
import { landingData, wantsApp, LANDING_CLASSES, LANDING_FAQ } from './landing.js';
import { googleEnabled } from './google.js';
import { isSupporter, supportersWall, givesBack, perks } from './billing.js';

const router = express.Router();


const templates = {};
let shareTemplate = '';
let embedTemplate = '';
let embedJTemplate = '';
// Absolute, unlike the style links: the embed runs on another origin.
const embedScriptUrls = [];

const vueRoutes = [ /* TODO - get this from same data source as Vue */
    { path: '/' },
    { path: '/signin' },
    { path: '/signin/reset-password' },
    { path: '/signin/forgot-username' },
    { path: '/pack' },
    { path: '/plan/:owner/:listId' },
    { path: '/profile' },
    { path: '/notifications' },
    { path: '/follow' },
    { path: '/leaderboard' },
    { path: '/print' },
    { path: '/report' },
    { path: '/staff/tickets' },
    { path: '/gear' },
    { path: '/welcome' },
    { path: '/kits' },
    { path: '/owner/catalog' },
    { path: '/owner/kits' },
    { path: '/owner/blog' },
    { path: '/owner/blog/:id' },
    { path: '/register' },
    { path: '/start' },
    { path: '/forgot-password' },
    { path: '/reset-password/:token' },
    { path: '/moderation' },
    { path: '/trips' },
    { path: '/trips/:id' },
    { path: '/developers' },
    { path: '/supporter' },
    { path: '/owner/revenue' },
    { path: '/owner/trails' },
    { path: '/owner/brands' },
    { path: '/owner/team' },
    { path: '/owner/activity' },
    { path: '/owner/members' },
];

let index = fs.readFileSync(path.join(import.meta.dirname, '../_index.html'), 'utf8');
let shareStylesHtml = '';
const shareStylesLinks = [];
let shareScriptsHtml = '';
let appScriptsHtml = '';
let appStylesHtml = '';
let docStylesHtml = '';

const manifestPath = path.join(import.meta.dirname, '../public/dist/.vite/manifest.json');
export const hasBuiltAssets = fs.existsSync(manifestPath);

if (hasBuiltAssets) {
    // Production / test: serve pre-built Vite assets
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    // An entry's stylesheets include those of the chunks it imports: CSS
    // shared between entries (the web fonts, for one) lands in a shared chunk,
    // and nothing loads it unless it's linked here.
    const entryCss = (key, seen = new Set()) => {
        const chunk = manifest[key];
        if (!chunk || seen.has(key)) return [];
        seen.add(key);
        const own = chunk.css || [];
        const imported = (chunk.imports || []).flatMap((k) => entryCss(k, seen));
        return [...new Set([...imported, ...own])];
    };

    // App entry
    const appEntry = manifest['client/lighterpack.js'];
    if (appEntry) {
        appScriptsHtml += `<script type="module" src='/dist/${appEntry.file}'></script>`;
        entryCss('client/lighterpack.js').forEach((cssFile) => {
            appStylesHtml += `<link rel='stylesheet' href='/dist/${cssFile}' />`;
        });
    }

    // Share entry
    const shareEntry = manifest['client/share-entry.js'];
    if (shareEntry) {
        shareScriptsHtml += `<script type="module" src='/dist/${shareEntry.file}'></script>`;
        entryCss('client/share-entry.js').forEach((cssFile) => {
            shareStylesHtml += `<link rel='stylesheet' href='/dist/${cssFile}' />`;
            shareStylesLinks.push(cssFile);
        });
    }

    const embedEntry = manifest['client/embed-entry.js'];
    if (embedEntry) {
        embedScriptUrls.push(`${config.get('deployUrl')}/e/dist/${embedEntry.file.replace('assets/', '')}`);
    }

    // Doc entry is CSS-only, so the manifest points `file` straight at the
    // stylesheet and there is no `css` array to walk.
    const docEntry = manifest['client/css/doc.scss'];
    if (docEntry) {
        docStylesHtml += `<link rel='stylesheet' href='/dist/${docEntry.file}' />`;
    }
} else {
    // Dev without a build: Vite runs as middleware on this same origin.
    appStylesHtml = '';
    appScriptsHtml = '<script type="module" src="/@vite/client"></script>'
        + '<script type="module" src="/client/lighterpack.js"></script>';
    shareStylesHtml = '';
    shareScriptsHtml = '<script type="module" src="/@vite/client"></script>'
        + '<script type="module" src="/client/share-entry.js"></script>';
    embedScriptUrls.push(`${config.get('deployUrl')}/client/embed-entry.js`);
    // Vite serves scss as a JS module that injects a style tag, so in dev the
    // doc pages do load a script even though the built version never does.
    docStylesHtml = '<script type="module" src="/@vite/client"></script>'
        + '<script type="module" src="/client/css/doc.scss"></script>';
}

// Google Analytics ID, if the owner set one, for the app and the public
// pages (never embeds, which live on other people's sites).
appScriptsHtml += analyticsMeta();
shareScriptsHtml += analyticsMeta();

index = index.replace('{{styles}}', appStylesHtml);
index = index.replace('{{scripts}}', appScriptsHtml);
// Social previews need an absolute image URL.
index = index.replace('content="/images/og-image.png"', `content="${config.get('deployUrl')}/images/og-image.png"`);

// Long-form document pages (/privacy, /terms, /accessibility) are rendered from markdown once
// at startup and served as static HTML — no JS, no database, nothing
// per-request to get wrong. The shared marked renderer is hardened for
// untrusted list descriptions: it drops inline HTML and stamps
// target="_blank" rel="nofollow ugc" on every link. That is wrong for a
// first-party document, so these get a default Marked instance of their own.
const docMarked = new Marked();

const docPages = [
    {
        path: '/privacy',
        file: 'PRIVACY.md',
        title: 'Privacy Policy',
        description: 'What Waymark Gear collects, who else handles it, and how to delete it.',
    },
    {
        path: '/terms',
        file: 'TERMS.md',
        title: 'Terms of Use',
        description: 'The house rules for using Waymark Gear, in plain English.',
    },
    {
        path: '/accessibility',
        file: 'ACCESSIBILITY.md',
        title: 'Accessibility',
        description: 'How Waymark Gear works with keyboards, screen readers and other assistive technology, and how to report a problem.',
    },
];

const docTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/doc.mustache'), 'utf8');

function renderDocPage(doc, sibling) {
    const source = applyAnalyticsBlocks(fs.readFileSync(path.join(import.meta.dirname, '..', doc.file), 'utf8'));
    // Wide tables must scroll inside their own box rather than widening the
    // page on a phone; marked has no hook for wrapping a block-level token.
    const content = docMarked.parse(source)
        .replace(/<table>/g, '<div class="lpDocTableScroll"><table>')
        .replace(/<\/table>/g, '</table></div>');

    return Mustache.render(docTemplate, {
        styles: docStylesHtml,
        content,
        title: doc.title,
        description: doc.description,
        path: doc.path,
        deployUrl: config.get('deployUrl'),
        siblingPath: sibling.path,
        siblingTitle: sibling.title,
    });
}

docPages.forEach((doc, i) => {
    // Each doc links to the next one in the list, so the two policies stay
    // reachable from each other without either page hardcoding the other.
    const sibling = docPages[(i + 1) % docPages.length];
    let page = '';
    try {
        page = renderDocPage(doc, sibling);
    } catch (err) {
        logger.error({ message: `Error rendering ${doc.file}`, err });
    }

    router.get(doc.path, (req, res) => {
        if (!page) {
            return res.status(500).send(`${doc.title} is temporarily unavailable.`);
        }
        res.set('Cache-Control', 'public, max-age=3600');
        return res.send(page);
    });
});

// ---- the homepage --------------------------------------------------------------

// Signed out: the server-rendered homepage (server/landing.js). Signed in,
// or a browser with an account-less library: the app, as before.
const landingTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/landing.mustache'), 'utf8');
const jsonLd = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

export function landingPageModel(data, deployUrl) {
    const n = (v) => Number(v || 0).toLocaleString('en-US');
    const title = 'Backpacking Gear Lists, Ultralight to Traditional | Waymark Gear';
    const description = 'Build your backpacking gear list, see your base weight, and find out what hikers carry on the PCT, AT and 40+ trails. Super ultralight to traditional. Free.';
    return {
        deployUrl,
        signupCta: 'Sign up free',
        googleOn: googleEnabled(),
        landingTitle: title,
        metaDescription: description,
        trailCount: data.trailCount ? `${Math.max(data.trailCount, 1)}` : '40+',
        kitCount: n(data.kitCount),
        hasKits: data.kitCount > 0,
        catalogCount: n(data.catalogCount),
        hasCatalog: data.catalogCount > 0,
        classes: LANDING_CLASSES.map((c) => ({ ...c, count: n(data.byClass[c.id]), hasCount: Boolean(data.byClass[c.id]) })),
        trails: data.trails.map((t) => ({
            slug: t.slug,
            name: t.name,
            // "PCT gear lists"; a two-letter short name (CT) says too little.
            label: t.short && t.short.length >= 3 ? t.short : t.name,
            listWord: t.count === 1 ? 'list' : 'lists',
            lengthMi: t.lengthMi ? n(t.lengthMi) : '',
            count: n(t.count),
            hasPacks: t.count > 0,
            avgBase: t.avgBaseWeightMg ? lbLabel(t.avgBaseWeightMg) : '',
        })),
        shakedowns: data.shakedowns.map((k) => ({
            externalId: k.externalId,
            name: k.name,
            username: k.username,
            trailName: k.trailName,
            base: k.baseWeightMg > 0 ? lbLabel(k.baseWeightMg) : '',
            replies: k.commentCount ? `${k.commentCount} ${k.commentCount === 1 ? 'suggestion' : 'suggestions'}` : 'No suggestions yet',
        })),
        hasShakedowns: data.shakedowns.length > 0,
        faq: LANDING_FAQ,
        perks: perks(),
        structuredData: jsonLd([
            { '@context': 'https://schema.org', '@type': 'Organization', name: 'Waymark Gear', url: `${deployUrl}/`, logo: `${deployUrl}/images/icon-512.png` },
            { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Waymark Gear', url: `${deployUrl}/` },
            {
                '@context': 'https://schema.org',
                '@type': 'WebApplication',
                name: 'Waymark Gear',
                url: `${deployUrl}/`,
                applicationCategory: 'LifestyleApplication',
                operatingSystem: 'Any (web browser)',
                description,
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            },
            {
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: LANDING_FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
            },
        ]),
    };
}

router.get('/', async (req, res, next) => {
    if (wantsApp(req)) return next();
    try {
        const model = { ...shareHead(), cspNonce: NONCE_PLACEHOLDER, path: '/', ...landingPageModel(await landingData(), config.get('deployUrl')) };
        res.set('Vary', 'Cookie');
        sendFresh(res, renderPage(landingTemplate, model, {}, '/'));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering homepage', err });
        next();
    }
});

// The app's public pages say what they are before any script runs, for search
// engines and link previews. The rest share the general title.
const APP_HEADS = {
    '/kits': ['Explore kits', 'Browse the packs hikers have published, from ultra-ultralight to traditional, by trip type and base weight.'],
    '/leaderboard': ['Leaderboards', 'The top voted and lightest published packs, by trip type.'],
    '/welcome': ['Welcome', "Featured kits, packs by trail, shakedown requests and what's new on Waymark Gear."],
    '/supporter': ['Support Waymark Gear', 'Every feature for planning your hike is free. Supporters keep it that way, and get a few extras.'],
    '/developers': ['API and AI assistants', 'Connect Claude, ChatGPT and other assistants to your closet, or build on the Waymark Gear API.'],
};

function appPage(route) {
    const head = APP_HEADS[route];
    if (!head) return index.replace('{{pageHead}}', '');
    const [name, description] = head.map(escapeHtml);
    const page = `${config.get('deployUrl')}${route}`;
    const title = name.includes('Waymark Gear') ? name : `${name} — Waymark Gear`;
    return index
        .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
        .replace(/(<meta (?:name|property)="(?:og:)?description" content=")[^"]*"/g, (_m, start) => `${start}${description}"`)
        .replace(/(<meta property="og:title" content=")[^"]*"/, (_m, start) => `${start}${name}"`)
        .replace('{{pageHead}}', () => `<link rel="canonical" href="${page}" />\n        <meta property="og:url" content="${page}" />`);
}

for (const route of vueRoutes) {
    const html = appPage(route.path);
    router.get(route.path, (req, res) => {
        // The app reads its language from <html lang> (server/i18n.js picked it).
        res.send(localizeHtml(html));
    });
}

// ---- search engines -----------------------------------------------------------

router.get('/robots.txt', (req, res) => {
    res.set('Cache-Control', 'public, max-age=86400');
    res.type('text/plain').send([
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Disallow: /moderation',
        'Disallow: /owner/',
        'Disallow: /profile',
        'Disallow: /pack',
        'Disallow: /start',
        'Disallow: /gear',
        'Disallow: /csv/',
        `Sitemap: ${config.get('deployUrl')}/sitemap.xml`,
        '',
    ].join('\n'));
});

// Published lists and the profiles of the people who published them.
// Rebuilt at most every 30 minutes.
// The sitemap index and its files, built daily from the database
// (server/sitemap.js). Served from disk; the very first request after a
// start waits for the first build.
const sendSitemap = (name) => async (req, res) => {
    try {
        await ensureSitemap(knex, { log: (err) => logWithRequest(req, { message: 'error building sitemap', err }) });
        const file = sitemapFile(name || `${req.params.name}.xml`);
        if (!file) return res.status(404).end();
        res.set('Cache-Control', 'public, max-age=3600');
        res.type('application/xml').sendFile(file);
    } catch (err) {
        logWithRequest(req, { message: 'error serving sitemap', err });
        res.status(500).end();
    }
};
router.get('/sitemap.xml', sendSitemap('sitemap.xml'));
router.get('/sitemaps/:name.xml', sendSitemap());

// ---- link-preview images -----------------------------------------------------

// What a list's preview card shows. `library` must have `list` totals computed.
function listCard(library, list, username, avatarUrl = '') {
    // One bar per category, or per category group.
    const categories = list.groupedCategories().map((block) => ({
        weightMg: block.categories.reduce((sum, c) => sum + c.subtotalWeight - c.subtotalWornWeight - c.subtotalConsumableWeight, 0),
    }));
    return {
        name: list.name,
        username,
        avatarUrl: avatarUrl || '',
        // Plain text, first ~2 lines' worth: markdown marks would look odd.
        description: String(list.description || '').replace(/[#*_`>[\]()!]/g, '').replace(/\s+/g, ' ').trim(),
        baseWeightMg: list.totalBaseWeight,
        itemCount: list.categoryIds.reduce((n, cid) => n + ((library.getCategoryById(cid) || { categoryItems: [] }).categoryItems.length), 0),
        weightClass: (WEIGHT_CLASSES.find((c) => c.id === weightClassFor(list.totalBaseWeight)) || {}).label || '',
        shakedown: Boolean(list.published && list.shakedown),
        categories,
    };
}

function sendPng(req, res, { png, etag }) {
    res.set('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    res.set('ETag', `"${etag}"`);
    if (req.get('If-None-Match') === `"${etag}"`) return res.status(304).end();
    res.type('png').send(png);
}

router.get('/og/r/:file', async (req, res) => {
    const m = String(req.params.file).match(/^([a-z0-9]{1,32})\.png$/i);
    if (!m) return res.status(404).end();
    try {
        const found = await libraryForExternalId(m[1]);
        if (!found) return res.status(404).end();
        const library = new Library();
        library.load(await applyCatalog(found.library));
        const list = library.lists.find((l) => l.externalId === m[1]);
        if (!list) return res.status(404).end();
        list.calculateTotals();
        sendPng(req, res, await listImage(listCard(library, list, found.username, found.avatar_url)));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering list image', err });
        res.status(500).end();
    }
});

router.get('/og/@:file', async (req, res) => {
    const m = String(req.params.file).match(/^([A-Za-z0-9_.-]{1,64})\.png$/);
    if (!m) return res.status(404).end();
    try {
        const found = await publicProfile(m[1]);
        if (!found) return res.status(404).end();
        const { profile, kits } = found;
        sendPng(req, res, await profileImage({
            name: profile.displayName || `@${profile.username}`,
            username: profile.username,
            trailName: profile.trailName,
            kitCount: kits.length,
            lightest: kits.length ? formatWeightMg(Math.min(...kits.map((k) => k.baseWeightMg)), bigUnit()) : '',
            initial: (profile.displayName || profile.username).trim().charAt(0).toUpperCase(),
            avatarUrl: profile.avatarUrl,
        }));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering profile image', err });
        res.status(500).end();
    }
});

// "Quilts 5 of 6": what sets a trail's packs apart, as on its page.
function trailCardModel({ trail, stats }) {
    const f = stats.features || {};
    const fact = (k, label) => (f[k] > 0 ? [`${label} ${shareLabel(f[k], stats.packs)}`] : []);
    return {
        name: trail.name,
        packs: stats.packs,
        median: stats.packs ? lbLabel(stats.medianMg) : '',
        facts: [...fact('quilt', 'Quilts'), ...fact('trail-runners', 'Trail runners'), ...fact('bear-canister', 'Bear canisters')].slice(0, 2),
    };
}

router.get('/og/trail/:file', async (req, res) => {
    const m = String(req.params.file).match(/^([a-z0-9-]{1,60})\.png$/);
    if (!m) return res.status(404).end();
    try {
        const card = await trails.trailCard(m[1]);
        if (!card) return res.status(404).end();
        sendPng(req, res, await trailImage(trailCardModel(card)));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering trail image', err });
        res.status(500).end();
    }
});

// ---- public @profiles --------------------------------------------------------

const profileTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/profile.mustache'), 'utf8');
const NETWORK_LABELS = { youtube: 'YouTube', x: 'X', instagram: 'Instagram', website: 'Website' };

function kitCardModel(kit) {
    return {
        externalId: kit.externalId,
        name: kit.name,
        baseWeight: formatWeightMg(kit.baseWeightMg, bigUnit()),
        weightClass: (WEIGHT_CLASSES.find((c) => c.id === kit.weightClass) || {}).label || '',
        itemCount: `${kit.itemCount} ${kit.itemCount === 1 ? 'item' : 'items'}`,
        description: kit.description ? kit.description.replace(/[#*_`>[\]()]/g, '').slice(0, 140) : '',
    };
}

router.get('/@:username', async (req, res) => {
    const username = String(req.params.username || '');
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(username)) return notFound(req, res, 'No such profile', '/kits', 'Explore kits');
    const cacheKey = `p:${username.toLowerCase()}:${req.query.view === 'gear' ? 'gear' : 'lists'}`;
    // Trips depend on who's reading (followers-only trips), so that tab is never cached.
    const tripsView = req.query.view === 'trips';
    const hit = !tripsView && cachedPage(cacheKey);
    if (hit) return sendCachedPage(req, res, hit);
    try {
        const found = await publicProfile(username);
        if (!found) return notFound(req, res, 'No such profile', '/kits', 'Explore kits');
        const { profile, featured, others, kits } = found;
        const gearView = req.query.view === 'gear';
        const trips = tripsView ? await tripsOnProfile(found.userId, await optionalUser(req)) : [];
        const gear = await publicGear(found.userId, kits.map((k) => k.externalId));
        const name = profile.displayName || `@${profile.username}`;
        const lightest = kits.length ? formatWeightMg(Math.min(...kits.map((k) => k.baseWeightMg)), bigUnit()) : '';
        const links = Object.entries(profile.links)
            .filter(([network, url]) => NETWORK_LABELS[network] && /^https:\/\//.test(url))
            .map(([network, url]) => ({ network, url, label: NETWORK_LABELS[network] }));
        const deployUrl = config.get('deployUrl');

        const model = {
            styles: shareStylesHtml,
            cspNonce: NONCE_PLACEHOLDER,
            deployUrl,
            username: profile.username,
            name,
            initial: (profile.displayName || profile.username).trim().charAt(0).toUpperCase(),
            trailName: profile.trailName,
            supporter: found.supporter,
            avatarUrl: profile.avatarUrl,
            bannerUrl: profile.bannerUrl,
            accent: profile.accent,
            ogImage: `${deployUrl}/og/@${profile.username}.png?v=${profileImageVersion({
                name, trailName: profile.trailName, avatarUrl: profile.avatarUrl, kitCount: kits.length, lightest,
            })}`,
            bioHtml: profile.bio ? marked(profile.bio) : '',
            links,
            hasLinks: links.length > 0,
            kitCount: kits.length,
            gearCount: gear.length,
            lightest,
            featured: featured.map(kitCardModel),
            others: others.map(kitCardModel),
            hasFeatured: featured.length > 0,
            hasOthers: others.length > 0,
            listsView: !gearView && !tripsView,
            tripsView,
            trips: trips.map((t) => ({
                ...t,
                dateRange: tripDateRange(t.startDate, t.endDate),
                entryLabel: `${t.entryCount} ${t.entryCount === 1 ? 'entry' : 'entries'}`,
                visibilityLabel: VISIBILITY_LABELS[t.visibility] || '',
                excerpt: plain(t.summary).slice(0, 160),
            })),
            hasTrips: trips.length > 0,
            gearView,
            scripts: shareScriptsHtml,
            tags: [...profile.tags.activities, ...profile.tags.seasons, ...profile.tags.custom],
            gear: gear.map((g) => ({
                ...g,
                photosJson: g.photos.length ? JSON.stringify(g.photos) : '',
                photoCount: g.photos.length,
                videoUrl: youTubeId(g.videoUrl) ? g.videoUrl : '',
                // The grid thumbnail: an uploaded gear photo, else the item image.
                thumbUrl: g.photos[0] || g.thumbUrl,
                initial: g.name.trim().charAt(0).toUpperCase(),
                weight: `${weightUtils.MgToFixedWeight(g.weightMg, g.unit)} ${g.unit}`,
            })),
            metaDescription: `${name} on Waymark Gear: ${kits.length} published ${kits.length === 1 ? 'list' : 'lists'}${lightest ? `, lightest base weight ${lightest}` : ''}.`,
        };
        const html = renderPage(profileTemplate, model, { kitCard: templates.t_kitCard || '' }, req.path);
        if (tripsView) return sendFresh(res, html);
        return sendCachedPage(req, res, storePage(cacheKey, html, found.userId));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering profile', err });
        res.status(500).send('An error occurred.');
    }
});

// ---- trip journals (/t/:id) and gear pages (/g/:id, /reviews) ------------

const tripTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/trip.mustache'), 'utf8');
const gearTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/gear-item.mustache'), 'utf8');
const compareTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/compare.mustache'), 'utf8');
const trailsTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/trails.mustache'), 'utf8');
const exploreGearTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/explore-gear.mustache'), 'utf8');
const brandsTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/brands.mustache'), 'utf8');
const blogTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/blog.mustache'), 'utf8');
const blogPostTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/blog-post.mustache'), 'utf8');
const VISIBILITY_LABELS = { followers: 'Followers only', private: 'Only you' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function shortDate(iso, withYear = true) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return `${MONTHS[m - 1]} ${d}${withYear ? `, ${y}` : ''}`;
}

export function tripDateRange(start, end) {
    if (!start) return '';
    if (!end || end === start) return shortDate(start);
    const sameYear = start.slice(0, 4) === end.slice(0, 4);
    return `${shortDate(start, !sameYear)} – ${shortDate(end)}`;
}

// Pack and kit weights in the reader's units: lb or kg (client/utils/units.js).
const bigUnit = () => unitFor('weight', currentUnits(), true);

const kmLabel = (km, imperial) => (imperial ? `${(km * 0.621371).toFixed(1)} mi` : `${km.toFixed(1)} km`);
const plain = (md) => String(md || '').replace(/[#*_`>[\]()!]/g, '').replace(/\s+/g, ' ').trim();

// For other modules' server-rendered pages (the OAuth consent page).
export const shareAssets = () => ({ styles: shareStylesHtml, scripts: shareScriptsHtml });

function shareHead() {
    // Pages without a picture of their own preview with the site's.
    return { defaultOgImage: `${config.get('deployUrl')}/images/og-image.png`, styles: shareStylesHtml, scripts: shareScriptsHtml, deployUrl: config.get('deployUrl') };
}

const notFoundTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/not-found.mustache'), 'utf8');

// A page that isn't there, with the site around it and a way on.
function notFound(req, res, heading = "That page isn't here", href = '/explore', label = 'Explore gear') {
    const model = { ...shareHead(), cspNonce: NONCE_PLACEHOLDER, heading, href, label };
    res.status(404);
    return sendFresh(res, renderPage(notFoundTemplate, model, {}, req.path));
}

// Pages that depend on who's reading: rendered every time, never cached.
function sendFresh(res, html) {
    res.set('Cache-Control', 'private, no-store');
    res.type('html').send(html.split(NONCE_PLACEHOLDER).join(res.locals.cspNonce || ''));
}

router.get('/t/:id', async (req, res) => {
    try {
        const viewer = await optionalUser(req);
        const view = await viewTrip(req.params.id, viewer);
        if (!view) return notFound(req, res, "That trip couldn't be found", '/trails', 'See trails');
        const { trip, author, list } = view;
        const imperial = currentUnits() === 'imperial';
        const totalKm = trip.entries.reduce((n, e) => n + (e.distanceKm || 0), 0);
        const days = trip.startDate && trip.endDate ? Math.round((Date.parse(trip.endDate) - Date.parse(trip.startDate)) / 86400000) + 1 : 0;
        const authorName = author.displayName || `@${author.username}`;
        const deployUrl = config.get('deployUrl');
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            id: trip.id,
            title: trip.title,
            username: author.username,
            authorName,
            mine: Boolean(viewer && viewer.username === author.username),
            isPublic: trip.visibility === 'public',
            visibilityLabel: VISIBILITY_LABELS[trip.visibility] || '',
            dateRange: tripDateRange(trip.startDate, trip.endDate),
            days: days > 0 ? days : '',
            entryCount: trip.entries.length,
            distance: totalKm ? kmLabel(totalKm, imperial) : '',
            coverUrl: trip.coverUrl,
            ogImage: trip.coverUrl ? `${deployUrl}${trip.coverUrl}` : '',
            summaryHtml: trip.summary ? marked(trip.summary) : '',
            list: list ? {
                name: list.name,
                baseWeight: formatWeightMg(list.baseWeightMg, imperial ? 'lb' : 'kg'),
                href: list.externalId && list.published ? `/r/${list.externalId}` : '',
            } : null,
            entries: trip.entries.map((e) => ({
                id: e.id,
                day: e.day && e.day > 0 ? e.day : '',
                date: e.date ? shortDate(e.date) : '',
                title: e.title,
                distance: e.distanceKm ? kmLabel(e.distanceKm, imperial) : '',
                bodyHtml: e.body ? marked(e.body) : '',
                photos: e.photos.map((url, i) => ({
                    url,
                    alt: `${trip.title}${e.day ? `, day ${e.day}` : ''}: photo ${i + 1}`,
                    set: JSON.stringify([...e.photos.slice(i), ...e.photos.slice(0, i)]),
                })),
            })),
            metaDescription: `${trip.title}: a trip journal by ${authorName}${tripDateRange(trip.startDate, trip.endDate) ? `, ${tripDateRange(trip.startDate, trip.endDate)}` : ''}. ${plain(trip.summary).slice(0, 140)}`.trim(),
        };
        sendFresh(res, renderPage(tripTemplate, model, {}, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering trip', err });
        res.status(500).send('An error occurred.');
    }
});

const STARS = (n) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);

function reviewModel(r) {
    const d = new Date(r.createdAt);
    return {
        ...r,
        stars: STARS(r.rating),
        when: `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`,
        bodyHtml: marked(r.body),
        hasProsCons: Boolean(r.pros || r.cons),
        itemName: r.item ? [r.item.brand, r.item.name].filter(Boolean).join(' ') : '',
    };
}

// The Buy button: one shop goes straight there; more open a Where to buy
// menu (templates/t_buy.mustache). Every link goes through /go, which picks
// the affiliate link or, for Supporters, the plain one.
function buyModel(item, badges, { from, testid, btnClass }) {
    const safe = { ...item, url: /^https:\/\//.test(item.url || '') ? item.url : '' };
    const options = buyOptions(safe, badges).map((o) => ({ ...o, href: `/go/${item.id}?from=${from}${o.index ? `&shop=${o.index}` : ''}` }));
    return {
        testid,
        btnClass,
        any: options.length > 0,
        single: options.length === 1 ? { href: options[0].href } : null,
        menu: options.length > 1 ? { count: options.length, countLabel: currentT()('gear.shops', { count: options.length }), options } : null,
    };
}

router.get('/g/:id', async (req, res) => {
    const id = String(req.params.id);
    if (!isUuid(id)) return notFound(req, res, 'No such gear');
    try {
        const item = await catalogItem(id);
        if (!item || item.status !== 'published') return notFound(req, res, 'No such gear');
        const viewer = await optionalUser(req);
        const { reviews } = await reviewsFor(id, viewer);
        const mine = viewer ? (await ratingFor(id, viewer)).mine : null;
        const uses = await knex('public_kits').whereRaw('? = any(catalog_ids)', [id]).count({ n: '*' }).first();
        const kitCount = Number(uses.n);
        const fullName = [item.brand, item.name].filter(Boolean).join(' ');
        const history = await priceHistory(id);
        const badges = await badgesFor([...(item.shops || []).map((x) => x.domain), item.url && new URL(item.url).hostname.replace(/^www\./, '')]);
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            path: `/g/${id}`,
            pageTitle: `${fullName}: weight, specs and price`,
            ogImage: item.imageUrl ? absolute(item.imageUrl) : '',
            metaDescription: `${gearSummary(item, fullName)}${item.rating.average ? ` Rated ${item.rating.average}/5 by ${item.rating.count} ${item.rating.count === 1 ? 'member' : 'members'} on Waymark Gear.` : ''}`,
            item: {
                ...item,
                initial: item.name.trim().charAt(0).toUpperCase(),
                weight: `${weightUtils.MgToFixedWeight(item.weightMg, item.unit)} ${item.unit}`,
                // Members' own weight, when ten or more agree: say so, and what
                // the brand says when that's different.
                weighed: weighedModel(item),
                price: item.price ? `${item.currency === 'USD' || !item.currency ? '$' : `${item.currency} `}${item.price}` : '',
                url: /^https:\/\//.test(item.url) ? item.url : '',
                buy: buyModel(item, badges, { from: 'gear', testid: 'gear-buy', btnClass: 'wgBtnGhost' }),
                average: item.rating.average,
                stars: item.rating.average ? STARS(Math.round(item.rating.average)) : '',
                countLabel: currentT()('gear.ratingFrom', { count: item.rating.count }),
                signedIn: Boolean(viewer),
                myRating: mine || '',
                myRatingNote: mine ? `You gave it ${mine} ${mine === 1 ? 'star' : 'stars'}: ${RATING_WORDS[mine]}. Change it any time.` : 'One tap. You can change it later.',
                rateOptions: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: `${n} ${n === 1 ? 'star' : 'stars'}, ${RATING_WORDS[n]}`, checked: mine === n, on: mine >= n })),
                kitCount,
                kitCountLabel: currentT()('gear.inLists', { count: kitCount }),
                searchName: encodeURIComponent(item.name),
                reviews: reviews.map(reviewModel),
                prices: priceModel(history),
                // "Trail weight: 26 oz (737.1 g)"... (client/utils/gear-specs.js)
                specs: specRows(item.category, item.specs, currentUnits()).map((r) => ({ ...r, label: currentT()(`spec.${r.key}`, {}, r.label) })),
            },
            // Blog posts that show it (a gear card, or a list it's on today).
            featuredIn: (await blog.featuredIn(id)).map(blogCard),
            featuredInLabel: currentT()('blog.featuredIn', {}, 'Featured in'),
            structuredData: jsonLd(gearStructuredData(item, fullName)),
        };
        sendFresh(res, renderPage(gearTemplate, model, { reviewCard: templates.t_reviewCard || '', buy: templates.t_buy || '' }, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering gear page', err });
        res.status(500).send('An error occurred.');
    }
});

// "Durston X-Mid 2 weighs 1090 g (38.4 oz). Size: 2P. Pitch: Trekking pole.
// Price: $319." for search results: the answer first, then its main specs.
function gearSummary(item, fullName) {
    const grams = Math.round(item.weightMg / 100) / 10;
    const ounces = Math.round(item.weightMg / 2834.95) / 10;
    const weight = item.weightMg > 0 ? `${fullName} weighs ${grams} g (${ounces} oz).` : `${fullName}: specs and price.`;
    const specs = specRows(item.category, item.specs, currentUnits()).slice(0, 3).map((s) => `${s.label}: ${s.text}.`);
    const price = Number(item.price) > 0 ? [`Price: ${moneyLabel(item.price, item.currency)}.`] : [];
    return [weight, ...specs, ...price].join(' ');
}

/**
 * A gear page's structured data: the Product (its weight and specs; an
 * offer only when it has a price, a rating only when members have rated
 * it) and the breadcrumb Explore → section → it.
 */
function gearStructuredData(item, fullName) {
    const deployUrl = config.get('deployUrl');
    const parent = parentOf(item.category);
    const parentInfo = parent ? PARENTS.find((p) => p.slug === parent) : null;
    const specs = specRows(item.category, item.specs, 'metric');
    const product = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: fullName,
        url: `${deployUrl}/g/${item.id}`,
        ...(item.brand ? { brand: { '@type': 'Brand', name: item.brand } } : {}),
        ...(item.category ? { category: item.category } : {}),
        ...(item.sku ? { sku: item.sku } : {}),
        ...(item.imageUrl ? { image: absolute(item.imageUrl) } : {}),
        description: item.description || `${fullName}: ${Math.round(item.weightMg / 100) / 10} g.`,
        weight: { '@type': 'QuantitativeValue', value: Math.round(item.weightMg / 100) / 10, unitCode: 'GRM' },
        ...(specs.length ? { additionalProperty: specs.slice(0, 12).map((s) => ({ '@type': 'PropertyValue', name: s.label, value: s.text })) } : {}),
        ...(Number(item.price) > 0 ? { offers: { '@type': 'Offer', price: Number(item.price).toFixed(2), priceCurrency: item.currency || 'USD', url: `${deployUrl}/g/${item.id}` } } : {}),
        ...(item.rating && item.rating.count > 0 && item.rating.average
            ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: item.rating.average, ratingCount: item.rating.count, bestRating: 5, worstRating: 1 } }
            : {}),
    };
    const crumbs = [
        { name: 'Waymark Gear', item: `${deployUrl}/` },
        { name: 'Explore', item: `${deployUrl}/explore` },
        ...(parentInfo ? [{ name: parentInfo.name, item: `${deployUrl}/explore/${parentInfo.slug}` }] : []),
        { name: fullName, item: `${deployUrl}/g/${item.id}` },
    ];
    return [product, { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, n) => ({ '@type': 'ListItem', position: n + 1, ...c })) }];
}

const moneyLabel = (n, currency) => `${!currency || currency === 'USD' ? '$' : `${currency} `}${Number(n).toFixed(2).replace(/\.00$/, '')}`;

// Price history for the gear page: a small line, the lowest price and the
// changes, oldest first.
function priceModel(history) {
    if (history.length < 2) return null;
    const values = history.map((h) => h.price);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const w = 240;
    const h = 48;
    const points = history.map((p, i) => {
        const x = (i / (history.length - 1)) * w;
        const y = hi === lo ? h / 2 : h - 4 - ((p.price - lo) / (hi - lo)) * (h - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return {
        points,
        lowest: moneyLabel(lo, history[0].currency),
        changes: history.slice(-6).reverse().map((p) => ({ price: moneyLabel(p.price, p.currency), when: shortDate(new Date(p.at).toISOString().slice(0, 10)) })),
    };
}

/**
 * A catalog item's community weight, for the gear page and Compare: who
 * weighed it, and the brand's weight when it's different (1% or more).
 * Null while the weight shown is the brand's.
 */
function weighedModel(item) {
    const c = item.community;
    if (!c || !c.weightMg) return null;
    const t = currentT();
    const brandDiffers = item.brandWeightMg > 0 && Math.abs(item.brandWeightMg - c.weightMg) / c.weightMg >= 0.01;
    return {
        label: t('gear.weighedBy', { count: c.count }),
        note: t('gear.weighedNote'),
        brand: brandDiffers ? t('gear.brandSays', { weight: `${weightUtils.MgToFixedWeight(item.brandWeightMg, item.unit)} ${item.unit}` }) : '',
    };
}

// Side-by-side comparison of up to four catalog items: /compare?ids=a,b,c
router.get('/compare', async (req, res) => {
    try {
        const ids = [...new Set(String(req.query.ids || '').split(',').map((x) => x.trim()).filter(isUuid))].slice(0, 4);
        const found = ids.length ? (await catalogSearch({ ids, limit: 4 })).items : [];
        const items = ids.map((id) => found.find((f) => f.id === id)).filter(Boolean);
        const ratings = await ratingsFor(items.map((i) => i.id));
        const compareBadges = await badgesFor(items.flatMap((i) => [...(i.shops || []).map((x) => x.domain), i.url ? new URL(i.url).hostname.replace(/^www\./, '') : '']));
        const lowestRows = items.length ? await knex('catalog_price_history').whereIn('catalog_id', items.map((i) => i.id))
            .groupBy('catalog_id').select('catalog_id', knex.raw('min(price)::float as low')) : [];
        const lowest = new Map(lowestRows.map((r) => [r.catalog_id, r.low]));
        const uses = items.length ? await knex.select('catalog_id').count({ n: '*' })
            .from(knex.select(knex.raw('unnest(catalog_ids) as catalog_id')).from('public_kits').as('u'))
            .whereIn('catalog_id', items.map((i) => i.id)).groupBy('catalog_id') : [];
        const useCount = new Map(uses.map((u) => [u.catalog_id, Number(u.n)]));
        const minWeight = Math.min(...items.map((i) => i.weightMg).filter((w) => w > 0));
        const priced = items.filter((i) => i.price);
        const minPrice = priced.length > 1 ? Math.min(...priced.map((i) => i.price)) : null;
        const names = items.map((i) => [i.brand, i.name].filter(Boolean).join(' '));
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            pageTitle: names.length ? `Compare: ${names.join(' vs ')}` : 'Compare gear',
            metaDescription: names.length ? `${names.join(', ')}: weight, price, ratings side by side.` : 'Compare backpacking gear side by side.',
            idsCsv: items.map((i) => i.id).join(','),
            hasItems: items.length > 0,
            // Specs side by side: every spec any of them has, the best marked
            // (brightest, warmest, most capacity...) where two or more say.
            specRows: compareSpecRows(items, currentUnits()).map((r) => ({
                ...r,
                label: currentT()(`spec.${r.key}`, {}, r.label),
                cells: r.cells.map((c) => ({ ...c, text: c.text || '—', tag: c.best ? 'best' : '' })),
            })),
            items: items.map((i) => {
                const r = ratings[i.id];
                const buy = buyModel(i, compareBadges, { from: 'compare', testid: 'compare-buy', btnClass: 'wgBtnPrimary' });
                return {
                    ...i,
                    initial: i.name.trim().charAt(0).toUpperCase(),
                    weight: `${weightUtils.MgToFixedWeight(i.weightMg, i.unit)} ${i.unit}`,
                    weighed: weighedModel(i),
                    lightest: items.length > 1 && i.weightMg === minWeight,
                    price: i.price ? moneyLabel(i.price, i.currency) : '',
                    cheapest: minPrice !== null && i.price === minPrice,
                    lowest: lowest.has(i.id) ? moneyLabel(lowest.get(i.id), i.currency) : '',
                    average: r ? r.average : null,
                    stars: r ? STARS(Math.round(r.average)) : '',
                    reviewCount: r ? r.count : 0,
                    uses: useCount.get(i.id) || 0,
                    description: i.description.slice(0, 300),
                    removeUrl: `/compare?ids=${items.filter((x) => x.id !== i.id).map((x) => x.id).join(',')}`,
                    buy,
                };
            }),
        };
        sendFresh(res, renderPage(compareTemplate, model, { buy: templates.t_buy || '' }, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering comparison', err });
        res.status(500).send('An error occurred.');
    }
});

// ---- trails (Phase 8) ---------------------------------------------------------

const lbLabel = (mg) => (mg || mg === 0 ? formatWeightMg(mg, bigUnit()) : '—');
// A share of a trail's packs. Under 10 packs a percentage claims more than
// the data has ("100% quilts" from 2 packs), so it reads as a count until then.
export const FEW_PACKS = 10;
export function shareLabel(percent, packs) {
    if (percent === undefined || percent === null) return '—';
    if (packs && packs < FEW_PACKS) return `${Math.round((percent * packs) / 100)} of ${packs}`;
    return `${percent}%`;
}
// The three feature tiles worth showing for a trail: the ones that set it
// apart, so the PCT shows bear canisters and the CDT ice axes.
const TILE_ORDER = ['bear-canister', 'ice-axe', 'messenger', 'umbrella', 'hammock', 'cold-soak'];

function trailBodyModel(data, comparison) {
    const { trail, stats } = data;
    const f = stats.features || {};
    const distinctive = TILE_ORDER.filter((k) => f[k] > 0).slice(0, 1);
    const tiles = ['quilt', 'trail-runners', ...(distinctive.length ? distinctive : ['messenger'])];
    const shortOrName = trail.short || trail.name;
    const compareKeys = [['packs', 'Packs'], ['median', 'Median base weight'], ['lightest', 'Lightest'], ...['quilt', 'trail-runners', 'bear-canister', 'ice-axe', 'messenger'].map((k) => [k, PACK_FEATURES[k].label])];
    return {
        pageTitle: `What people carry on the ${shortOrName}`,
        trail: { ...trail, shortOrName, notes: trail.notes || [] },
        parent: data.parent,
        sections: data.sections,
        hasSections: data.sections.length > 0,
        hasNotes: (trail.notes || []).length > 0,
        stats,
        median: lbLabel(stats.medianMg),
        lightest: lbLabel(stats.lightestMg),
        statTiles: stats.packs ? tiles.map((k) => ({ label: PACK_FEATURES[k].label.replace(' instead of a bag', 's'), value: shareLabel(f[k], stats.packs) })) : [],
        carried: data.carried.map((c) => ({ ...c, items: c.items.map((i) => ({ ...i, weight: `${weightUtils.MgToFixedWeight(i.weightMg, i.unit)} ${i.unit}`, shareText: i.packs < FEW_PACKS ? `${i.count} of ${i.packs} ${i.packs === 1 ? 'pack' : 'packs'}` : `${i.share}% of packs` })) })),
        hasCarried: data.carried.length > 0,
        sorts: Object.entries(trails.SORTS).map(([id, label]) => ({ id, label: id === 'year' ? `${data.year} class` : label, on: id === data.sort })),
        kits: data.kits.map((k) => {
            const total = k.categories.reduce((n, c) => n + Math.max(c.weightMg, 0), 0) || 1;
            return {
                ...k,
                baseWeight: lbLabel(k.baseWeightMg),
                tag: [k.trailYear, DIRECTIONS[k.trailDirection]].filter(Boolean).join(' '),
                comments: `${k.commentCount || 0} ${k.commentCount === 1 ? 'comment' : 'comments'}`,
                score: k.score || 0,
                bars: k.categories.filter((c) => c.weightMg > 0).map((c, i) => ({ flex: Math.max(1, Math.round((c.weightMg / total) * 100)), i: i % 6 })),
            };
        }),
        hasKits: data.kits.length > 0,
        sortNote: data.sort === 'shakedown' ? 'asking for a shakedown' : data.sort === 'year' ? `for ${data.year}` : '',
        hasComparison: comparison.length > 1,
        comparison: comparison.map((c, i) => ({ slug: c.trail.slug, label: c.trail.short || c.trail.name, me: i === 0 })),
        compareRows: compareKeys.map(([key, label]) => ({
            label,
            cells: comparison.map((c, i) => {
                const st = c.stats;
                let value;
                if (key === 'packs') value = String(st.packs);
                else if (!st.packs) value = '—';
                else if (key === 'median') value = lbLabel(st.medianMg);
                else if (key === 'lightest') value = lbLabel(st.lightestMg);
                else value = shareLabel(st.features[key], st.packs);
                return { value, me: i === 0 };
            }),
        })),
    };
}

// The Brands directory. Every published brand is in the page (there are
// dozens, not thousands), with the ones the filters rule out hidden, so the
// browser can filter in place and the URL still works without JavaScript.
// ---- Explore gear: the catalog by category, then one category with filters ----

// Links to the old Explore kits page (/explore?class=ul, ?q=...) go to /kits.
const KIT_PARAMS = ['class', 'q', 'trip', 'sort', 'featured', 'shakedown', 'following', 'trail', 'year', 'page'];

router.get('/explore', async (req, res) => {
    if (KIT_PARAMS.some((k) => k in req.query)) {
        const qs = new URLSearchParams(req.query).toString();
        return res.redirect(301, `/kits${qs ? `?${qs}` : ''}`);
    }
    try {
        const categories = await catalogCategories();
        const index = exploreIndex(categories);
        const t = currentT();
        // Pack's and Water's sub-items are their types (Fastpacks, Daypacks;
        // Filters, Bottles, Bladders), linked straight to that filter, not
        // their categories.
        const subtypeChildren = {};
        for (const [slug, sub] of Object.entries(await catalogSubtypes(categories, { limit: MAX_SECTION_ITEMS }))) {
            const p = { slug };
            subtypeChildren[slug] = sub.options.map((o) => ({ slug: o.value, name: t(`explore.subtype.${sub.key}.${o.value}`, {}, o.name), count: o.count, href: `/explore/${p.slug}?${sub.key}=${o.value}` }));
        }
        // Parents' names and notes in the reader's language; categories keep
        // the catalog's names.
        const shape = (s) => ({
            ...s,
            ...(PARENT_SLUGS.has(s.slug) ? { name: t(`explore.parent.${s.slug}`, {}, s.name), note: t(`explore.parent.${s.slug}.note`, {}, s.note) } : {}),
            countLabel: s.count ? t('explore.items', { count: s.count }) : t('explore.comingSoon'),
            children: subtypeChildren[s.slug] || s.children.map((c) => ({ ...c, href: `/explore/${s.slug}?cat=${c.slug}` })),
        });
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            path: '/explore',
            canonicalPath: '/explore',
            pageTitle: t('explore.title'),
            metaDescription: 'Backpacking gear by category: packs, shelters, sleep systems, clothing and more, with weights, prices and specs to filter by.',
            index: {
                parents: index.filter((s) => PARENT_SLUGS.has(s.slug)).map(shape),
                others: index.filter((s) => !PARENT_SLUGS.has(s.slug)).map(shape),
            },
        };
        sendFresh(res, renderPage(exploreGearTemplate, model, {}, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering explore', err });
        res.status(500).send('An error occurred.');
    }
});

/**
 * An Explore section's structured data: the gear it shows first, as an
 * ItemList (in the page's order, up to 20), and the breadcrumb
 * Explore → parent → section.
 */
function exploreStructuredData(section, entries, req) {
    const deployUrl = config.get('deployUrl');
    const crumbs = [
        { name: 'Waymark Gear', item: `${deployUrl}/` },
        { name: 'Explore', item: `${deployUrl}/explore` },
        ...(section.parent ? [{ name: section.parent.name, item: `${deployUrl}/explore/${section.parent.slug}` }] : []),
        { name: section.title, item: `${deployUrl}/explore/${section.slug}` },
    ];
    const out = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, n) => ({ '@type': 'ListItem', position: n + 1, ...c })) }];
    if (entries.length) {
        out.push({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: section.title,
            url: `${deployUrl}${req.originalUrl}`,
            numberOfItems: entries.length,
            itemListElement: entries.map((e, n) => ({ '@type': 'ListItem', position: n + 1, url: `${deployUrl}/g/${e.id}`, name: `${e.brand ? `${e.brand} ` : ''}${e.name}` })),
        });
    }
    return out;
}

const SORTS = [['rating', 'Top rated'], ['weight', 'Lightest first'], ['price', 'Price, low to high'], ['name', 'Name']];
// Enough for any one category; filtering happens on the page.
const MAX_SECTION_ITEMS = 3000;

router.get('/explore/:slug', async (req, res) => {
    const slug = String(req.params.slug).toLowerCase();
    if (!/^[a-z0-9-]{1,80}$/.test(slug)) return notFound(req, res);
    try {
        const categories = await catalogCategories();
        const found = resolveSection(slug, categories);
        if (!found) return res.redirect(302, '/explore');
        const t = currentT();
        // A parent's name and note, and its breadcrumb, in the reader's language.
        const parentName = (p) => (p ? { ...p, name: t(`explore.parent.${p.slug}`, {}, p.name) } : p);
        const section = PARENT_SLUGS.has(found.slug) && !found.parent
            ? { ...found, title: t(`explore.parent.${found.slug}`, {}, found.title), note: t(`explore.parent.${found.slug}.note`, {}, found.note) }
            : { ...found, parent: parentName(found.parent) };
        const rangeWords = { any: t('explore.any'), upTo: t('explore.upTo'), atLeast: t('explore.atLeast') };
        const rows = section.categories.length
            ? await knex('catalog_items').where({ status: 'published' }).whereIn('category', section.categories).limit(MAX_SECTION_ITEMS)
            : [];
        const entries = rows.map(catalogToApi);
        const items = entries.map(filterItem);
        // The section's own gear types offer their filters even before
        // the catalog has those specs filled in.
        const facets = facetsFor(items, { categories: section.categories });
        // Spec filters follow the ticked categories: Shell in Clothing
        // offers a shell's, Tent in Shelter a tent's (chosenTypes).
        const parsed = readFilters(req.query);
        const types = chosenTypes(parsed, items);
        const filters = withoutHiddenSpecs(parsed, types);
        const shown = items.filter((i) => matchesFilters(i, filters));
        const byBrand = brandCounts(parsed, items);
        const byId = new Map(entries.map((e) => [e.id, e]));

        const rangeOf = (key, label, facet, chosen, stops) => ({
            key,
            label,
            min: facet.min,
            max: facet.max,
            step: stops ? (stops.every((n) => n % 50 === 0) ? 50 : 1) : facet.step,
            stops: stops ? stops.join(',') : '',
            // Folded unless it's set.
            open: chosen.min !== undefined || chosen.max !== undefined,
            lo: chosen.min ?? facet.min,
            hi: chosen.max ?? facet.max,
            text: rangeLabel(key, chosen.min, chosen.max, facet, rangeWords, currentUnits()),
            ariaMin: t('explore.atLeastAria', { label }),
            ariaMax: t('explore.atMostAria', { label }),
        });
        const on = (list, value) => list.includes(value);
        // The filter column, in order: category, brand, weight, price, then
        // the section's specs in their type's order (a pack's max carry,
        // volume, pack type, straps...).
        const packs = section.categories.length > 0 && section.categories.every((c) => (specTypeFor(c) || {}).id === 'pack');
        const blocks = [];
        if (facets.weight) blocks.push({ range: rangeOf('weight', t(packs ? 'explore.packWeight' : 'explore.weight'), facets.weight, filters.weight) });
        if (facets.price) blocks.push({ range: rangeOf('price', t('explore.price'), facets.price, filters.price) });
        for (const f of facets.specs) {
            // In a mixed section (Sleep System), say which gear a spec is about.
            const appliesTo = specAppliesLabel(f.key, section.categories, t);
            const label = t(`spec.${f.key}`, {}, f.label);
            const forTypes = { types: specTypes(f.key).join(' '), hidden: !specShown(f.key, types) };
            if (f.kind === 'range') blocks.push({ range: { ...rangeOf(f.key, label, f, filters.specs[f.key] || {}, f.stops), appliesTo, ...forTypes } });
            else {
                blocks.push({
                    match: {
                        ...f,
                        label,
                        appliesTo,
                        ...forTypes,
                        open: Boolean(filters.specs[f.key] && filters.specs[f.key].any && filters.specs[f.key].any.length),
                        options: f.options.map((o) => {
                            const checked = Boolean(filters.specs[f.key] && filters.specs[f.key].any.includes(o.value));
                            return { ...o, key: f.key, on: checked, off: false };
                        }),
                    },
                });
            }
        }
        const total = items.length;
        const active = activeFilterCount(filters);
        // Pack's sub-items as a row of chips over the results: All, Packs,
        // Fastpacks, Hydration vests. Each is a link (no script needed) that
        // the page script turns into an in-place filter.
        const sub = PARENT_SLUGS.has(slug) ? subtypesOf(slug, items) : null;
        const chosenSub = sub && filters.specs[sub.key] ? filters.specs[sub.key].any : [];
        const subtypes = sub && sub.options.length > 1 ? {
            key: sub.key,
            label: t(`explore.subtypes.${slug}`, {}, `${section.title} types`),
            all: { name: t('explore.subtypeAll', {}, 'All'), count: total, href: `/explore/${slug}`, on: chosenSub.length === 0 },
            options: sub.options.map((o) => ({ ...o, name: t(`explore.subtype.${sub.key}.${o.value}`, {}, o.name), href: `/explore/${slug}?${sub.key}=${o.value}`, on: chosenSub.length === 1 && chosenSub[0] === o.value })),
        } : null;
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            path: req.path,
            canonicalPath: `/explore/${slug}`,
            pageTitle: `${section.title}: compare by weight, price and specs`,
            metaDescription: `${total} ${section.title.toLowerCase()} ${total === 1 ? 'item' : 'items'} on Waymark Gear. Filter by weight, price, brand and specs.`,
            section: {
                slug,
                title: section.title,
                note: section.note,
                parent: section.parent,
                activeLabel: active ? `(${active})` : '',
                subtypes,
                sort: filters.sort,
                sorts: SORTS.map(([value, label]) => ({ value, label: t(`explore.sort.${value}`, {}, label), on: value === filters.sort })),
                facets: {
                    // With sub-item chips (Pack's types), categories would say the
                    // same thing twice: the chips stand in for them.
                    cats: facets.cats.length > 1 && !subtypes ? facets.cats.map((c) => ({ ...c, on: on(filters.cats, c.value) })) : [],
                    brands: facets.brands.length > 1 ? facets.brands.map((b) => {
                        // Only brands with gear in the ticked categories (brandCounts);
                        // a ticked brand stays so it can be unticked.
                        const n = byBrand[b.value] || 0;
                        const checked = on(filters.brands, b.value);
                        return { ...b, count: n, on: checked, hidden: !n && !checked };
                    }) : [],
                    catsOpen: filters.cats.length > 0,
                    brandsOpen: filters.brands.length > 0,
                },
                blocks,
                total,
                anyShown: shown.length > 0,
                countLabel: shown.length === total ? t('explore.items', { count: total }) : t('explore.itemsOf', { shown: shown.length, total }),
                // What the page's script needs to say as filters change.
                wordsJson: JSON.stringify(Object.fromEntries(['explore.items', 'explore.itemsOf', 'explore.any', 'explore.upTo', 'explore.atLeast']
                    .map((k) => [k, t.raw(k)]))),
                items: sortItems(items, filters.sort).map((i) => {
                    const e = byId.get(i.id);
                    return {
                        ...i,
                        brand: e.brand,
                        brandKey: brandKey(i.brand),
                        sortName: `${e.brand} ${e.name}`.trim(),
                        initial: e.name.trim().charAt(0).toUpperCase(),
                        thumbUrl: thumbnailUrl(e.imageUrl || ''),
                        weightText: formatWeightG(i.weight, currentUnits()),
                        priceValue: i.price === null ? '' : String(i.price),
                        priceText: i.price ? `$${Number(i.price).toFixed(0)}` : '',
                        specsJson: JSON.stringify(i.specs),
                        keySpecs: specRows(e.category, e.specs, currentUnits()).slice(0, 3),
                        ratingAvg: e.rating.average,
                        ratingStars: e.rating.average ? STARS(Math.round(e.rating.average)) : '',
                        ratingCount: e.rating.count,
                        ratingLabel: e.rating.count ? `${e.rating.average} out of 5 from ${e.rating.count} ${e.rating.count === 1 ? 'rating' : 'ratings'}` : '',
                        shown: matchesFilters(i, filters),
                    };
                }),
            },
            // Posts built on this section's lists (or its parent's).
            fromBlog: (await blog.postsForSections([section.slug, section.parent && section.parent.slug, parentOf((section.categories || [])[0])])).map(blogCard),
            fromBlogLabel: t('blog.fromBlog', {}, 'From the blog'),
            structuredData: jsonLd(exploreStructuredData(section, sortItems(shown, filters.sort).slice(0, 20).map((i) => byId.get(i.id)), req)),
        };
        sendFresh(res, renderPage(exploreGearTemplate, model, {}, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering explore section', err });
        res.status(500).send('An error occurred.');
    }
});

router.get('/brands', async (req, res) => {
    try {
        const type = GEAR_TYPE_IDS.has(String(req.query.type)) ? String(req.query.type) : '';
        const filters = { q: String(req.query.q || '').trim().slice(0, 80), cottage: req.query.cottage === '1', type };
        const rows = await publishedBrands();
        const brands = rows.map((b) => ({
            id: b.id,
            name: b.name,
            initial: b.name.charAt(0).toUpperCase(),
            description: b.description,
            logoUrl: b.logo_url,
            url: b.url,
            cottage: b.cottage,
            country: b.country,
            hasMeta: Boolean(b.cottage || b.country),
            typeIds: (b.gear_types || []).join(' '),
            typeLabels: (b.gear_types || []).map(gearTypeLabel),
            shown: matchesBrand(b, filters),
        }));
        const shown = brands.filter((b) => b.shown).length;
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            path: '/brands',
            pageTitle: 'Gear brands',
            metaDescription: 'Backpacking gear makers, from big brands to cottage shops: search by name or by what they make.',
            filters,
            types: GEAR_TYPES.map((t) => ({ ...t, on: t.id === type })),
            brands,
            total: brands.length,
            anyShown: shown > 0,
            countLabel: shown === brands.length ? `${brands.length} ${brands.length === 1 ? 'brand' : 'brands'}` : `${shown} of ${brands.length} brands`,
        };
        sendFresh(res, renderPage(brandsTemplate, model, {}, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering brands', err });
        res.status(500).send('An error occurred.');
    }
});

// The Supporters wall: those who chose to be thanked by name.
const supportersTemplate = fs.readFileSync(path.join(import.meta.dirname, '../templates/supporters.mustache'), 'utf8');
router.get('/supporters', async (req, res) => {
    try {
        const supporters = (await supportersWall()).map((s) => ({ ...s, initial: s.username.slice(0, 1) }));
        const model = { ...shareHead(), cspNonce: NONCE_PLACEHOLDER, path: '/supporters', supporters, count: supporters.length, givesBack: givesBack() };
        sendFresh(res, renderPage(supportersTemplate, model, {}, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering supporters wall', err });
        res.status(500).send('An error occurred.');
    }
});

router.get('/trails', async (req, res) => {
    if (req.query.t) return res.redirect(301, `/trails/${encodeURIComponent(String(req.query.t))}`);
    const top = await trails.topTrails(1).catch(() => []);
    if (!top.length) return res.redirect(302, '/trails/all');
    res.redirect(302, `/trails/${top[0].slug}`);
});

router.get('/trails/all', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim().slice(0, 80);
        const list = q ? await trails.searchTrails(q, 25) : await trails.allTrails();
        const COUNTRY = { US: 'United States', CA: 'Canada', NZ: 'New Zealand', AU: 'Australia', GB: 'United Kingdom', FR: 'France', ES: 'Spain', CH: 'Switzerland', SE: 'Sweden', TR: 'Turkey', NP: 'Nepal' };
        const groups = new Map();
        for (const t of list) {
            const label = COUNTRY[t.country] || 'Elsewhere';
            if (!groups.has(label)) groups.set(label, []);
            groups.get(label).push(t);
        }
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            path: '/trails/all',
            pageTitle: 'All trails',
            metaDescription: 'Every trail on Waymark Gear, with the pack lists hikers have published for each.',
            directory: { q, count: list.length, groups: [...groups].map(([label, ts]) => ({ label, trails: ts })) },
        };
        sendFresh(res, renderPage(trailsTemplate, model, { trailBody: templates.t_trailBody || '' }, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering trail directory', err });
        res.status(500).send('An error occurred.');
    }
});

router.get('/trails/:slug', async (req, res) => {
    try {
        const data = await trails.trailPage(req.params.slug, { sort: String(req.query.sort || 'top') });
        if (!data) return notFound(req, res, 'No such trail', '/trails/all', 'See all trails');
        const body = trailBodyModel(data, await trails.comparison(data.trail.slug));
        // The picker swaps just the body in place.
        if (req.query.partial === '1') {
            res.set('Cache-Control', 'no-store');
            return res.type('html').send(Mustache.render(templates.t_trailBody || '', body));
        }
        const top = await trails.topTrails(8);
        const chips = [...top];
        if (!chips.some((t) => t.slug === data.trail.slug)) chips.unshift(data.trail);
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            path: `/trails/${data.trail.slug}`,
            metaDescription: `${data.stats.packs} pack lists for the ${data.trail.name}${data.stats.packs ? `: median base weight ${lbLabel(data.stats.medianMg)}` : ''}. What hikers carry, and how it compares.`,
            ...body,
            ogImage: `${config.get('deployUrl')}/og/trail/${data.trail.slug}.png?v=${trailImageVersion(trailCardModel(data))}`,
            trailView: true,
            chips: chips.map((t) => ({ slug: t.slug, label: t.short || t.name, count: t.count || 0, on: t.slug === data.trail.slug })),
        };
        sendFresh(res, renderPage(trailsTemplate, model, { trailBody: templates.t_trailBody || '' }, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering trail', err });
        res.status(500).send('An error occurred.');
    }
});

router.get('/reviews', async (req, res) => {
    try {
        const reviews = await latestReviews({ limit: 30 });
        const model = {
            ...shareHead(),
            cspNonce: NONCE_PLACEHOLDER,
            path: '/reviews',
            pageTitle: 'Gear reviews',
            metaDescription: 'Long-term backpacking gear reviews from the Waymark Gear team.',
            latest: { reviews: reviews.map(reviewModel), openReviews: config.has('openReviews') && config.get('openReviews') },
        };
        sendFresh(res, renderPage(gearTemplate, model, { reviewCard: templates.t_reviewCard || '' }, req.path));
    } catch (err) {
        logWithRequest(req, { message: 'error rendering reviews', err });
        res.status(500).send('An error occurred.');
    }
});

router.get('/r/:id', (req, res) => {
    renderListView(req, res);
});

async function renderListView(req, res) {
    const id = String(req.params.id).trim();

    if (!id) {
        res.status(400).send('No list specified!');
        return;
    }

    const cacheKey = `r:${id}`;
    const hit = cachedPage(cacheKey);
    if (hit) return sendCachedPage(req, res, hit);

    try {
        const user = await libraryForExternalId(id);

        if (!user) {
            notFound(req, res, "That list isn't here", '/kits', 'Explore kits');
            return;
        }

        const library = new Library();
        let list;

        if (typeof (user.library) === 'undefined') {
            logWithRequest(req, `Undefined user library with list ID ${id}`);
            return res.status(500).send('Unknown error.');
        }

        library.load(await applyCatalog(user.library));
        for (const i in library.lists) {
            if (library.lists[i].externalId && library.lists[i].externalId == id) {
                library.defaultListId = library.lists[i].id;
                list = library.lists[i];
                break;
            }
        }

        if (!list) { //List is in the DB but not the library
            notFound(req, res, "That list isn't here", '/kits', 'Explore kits');
            return;
        }

        const chartData = escape(JSON.stringify(list.renderChart('total', false)));
        const renderedCategories = renderLibrary(library, {
            itemTemplate: templates.t_itemShare,
            ratings: await listRatings(library, list),
            categoryTemplate: templates.t_categoryShare,
            optionalFields: list.optionalFields,
            unitSelectTemplate: templates.t_unitSelect,
            currencySymbol: library.currencySymbol,
        });

        const renderedTotals = renderLibraryTotals(library, templates.t_totals, templates.t_unitSelect);

        let model = {
            listName: list.name,
            chartData,
            renderedCategories,
            renderedTotals,
            optionalFields: list.optionalFields,
            renderedDescription: marked(list.description),
            scripts: shareScriptsHtml,
            styles: shareStylesHtml,
            cspNonce: res.locals.cspNonce,
            externalId: id,
            username: user.username,
            supporter: isSupporter(user),
            published: Boolean(list.published),
            shakedown: Boolean(list.published && list.shakedown),
            tripTypeLabel: TRIP_TYPE_LABELS[list.tripType] || '',
            trailLabel: list.trail ? [list.trail.short || list.trail.name, list.trail.year, DIRECTIONS[list.trail.direction]].filter(Boolean).join(' ') : '',
            trailSlug: list.trail && list.trail.slug ? list.trail.slug : '',
            ogImage: `${config.get('deployUrl')}/og/r/${id}.png?v=${listImageVersion(listCard(library, list, user.username, user.avatar_url))}`,
            baseWeight: formatWeightMg(list.totalBaseWeight, bigUnit()),
            weightClass: (WEIGHT_CLASSES.find((c) => c.id === weightClassFor(list.totalBaseWeight)) || {}).label,
            itemCount: list.categoryIds.reduce((n, cid) => n + ((library.getCategoryById(cid) || { categoryItems: [] }).categoryItems.length), 0),
            deployUrl: config.get('deployUrl'),
            metaDescription: `${list.name || 'A gear list'} by @${user.username}: ${formatWeightMg(list.totalBaseWeight, bigUnit())} base weight. Built with Waymark Gear.`,
        };

        Object.assign(model, templates);
        model.cspNonce = NONCE_PLACEHOLDER;
        return sendCachedPage(req, res, storePage(cacheKey, renderPage(shareTemplate, model, {}, req.path), user.user_id));
    } catch (err) {
        logWithRequest(req, {message: 'error rendering list', err});
        return res.status(500).send('An error occurred.');
    }
}

// The embed's bundle, served from a path we control so it can carry CORS —
// module scripts are fetched cors-mode, and /dist is served by Apache. The
// whole asset dir, not just the entry: the entry imports its chunks relatively.
// Filenames are content-hashed, hence immutable.
router.use('/e/dist', express.static(path.join(import.meta.dirname, '../public/dist/assets'), {
    immutable: true,
    maxAge: '1y',
    setHeaders: (res) => res.set('Access-Control-Allow-Origin', '*'),
}));

router.get('/e/:id', (req, res) => {
    renderEmberView(req, res);
});

async function renderEmberView(req, res) {
    const id = String(req.params.id).trim();

    if (!id) {
        res.status(400).send('No list specified!');
        return;
    }

    try {
        const user = await libraryForExternalId(id);

        if (!user) {
            res.status(400).send('Invalid list specified.');
            return;
        }

        const library = new Library();
        let list;

        if (typeof (user.library) === 'undefined') {
            logWithRequest(req, `Undefined user library with list ID ${id}`);
            return res.status(500).send('Unknown error.');
        }

        library.load(await applyCatalog(user.library));
        for (const i in library.lists) {
            if (library.lists[i].externalId && library.lists[i].externalId == id) {
                library.defaultListId = library.lists[i].id;
                list = library.lists[i];
                break;
            }
        }

        if (!list) { // List is in the DB but not the library
            res.status(400).send('Invalid list specified.');
            return;
        }

        const chartData = escape(JSON.stringify(list.renderChart('total', false)));

        const renderedCategories = renderLibrary(library, {
            itemTemplate: templates.t_itemShare,
            ratings: await listRatings(library, list),
            categoryTemplate: templates.t_categoryShare,
            optionalFields: list.optionalFields,
            unitSelectTemplate: templates.t_unitSelect,
            renderedDescription: marked(list.description),
            currencySymbol: library.currencySymbol,
        });

        const renderedTotals = renderLibraryTotals(library, templates.t_totals, templates.t_unitSelect);

        let model = {
            externalId: id,
            listName: list.name,
            chartData,
            renderedCategories,
            renderedTotals,
            optionalFields: list.optionalFields,
            renderedDescription: marked(list.description),
            baseUrl: config.get('deployUrl'),
            styles: shareStylesLinks,
            scripts: embedScriptUrls,
        };
        Object.assign(model, templates);
        model.renderedTemplate = escape(Mustache.render(embedTemplate, model));
        res.type('application/javascript');
        res.send(Mustache.render(embedJTemplate, model));
    } catch (err) {
        logWithRequest(req, {message: 'error rendering ember', err});
        return res.status(500).send('An error occurred.');
    }
}

router.get('/csv/:id', (req, res) => {
    renderListCSV(req, res);   
});

async function renderListCSV(req, res) {
    const id = req.params.id;

    if (!id) {
        res.status(400).send('No list specified!');
        return;
    }

    try {
        const user = await libraryForExternalId(id);

        if (!user) {
            res.status(400).send('Invalid list specified.');
            return;
        }

        const library = new Library();
        let list;

        if (typeof (user.library) === 'undefined') {
            logWithRequest(req, `Undefined user library with list ID ${id}`);
            return res.status(500).send('Unknown error.');
        }

        library.load(await applyCatalog(user.library));
        for (var i in library.lists) {
            if (library.lists[i].externalId && library.lists[i].externalId == id) {
                library.defaultListId = library.lists[i].id;
                list = library.lists[i];
                break;
            }
        }

        if (!list) {
            res.status(400).send('Invalid list specified.');
            return;
        }

        const out = listToCsv(library, list);

        let filename = list.name;
        if (!filename) filename = id;
        filename = filename.replace(/[^a-z0-9-]/gi, '_');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment;filename=${filename}.csv`);
        res.send(out);
    } catch (err) {
        logWithRequest(req, {message: 'error rendering csv', err});
        return res.status(500).send('An error occurred.');
    }
}

function init() {
    fs.readdir(path.join(import.meta.dirname, '../templates'), (err, files) => {
        if (err) {
            logger.error({message: 'Error loading templates', err});
        }
        files.filter((file) => (file.substr(0, 2) == 't_' && file.substr(-9) == '.mustache')).forEach((file) => {
            const fileShort = file.substr(0, file.length - 9);
            const data = fs.readFileSync(path.join(import.meta.dirname, '../templates/', file));
            templates[fileShort] = data.toString();
        });

        fs.readFile(path.join(import.meta.dirname, '../templates/share.mustache'), (err, data) => {
            if (!err) {
                shareTemplate = data.toString();
                shareTemplate = shareTemplate.replace(/\r?\n|\r/g, '');
            } else {
                logger.error({message: 'ERROR reading share.mustache', err});
            }
        });

        fs.readFile(path.join(import.meta.dirname, '../templates/embed.mustache'), (err, data) => {
            if (!err) {
                embedTemplate = data.toString();
                embedTemplate = embedTemplate.replace(/\r?\n|\r/g, '');
            } else {
                logger.error({message: 'ERROR reading embed.mustache', err});
            }
        });

        fs.readFile(path.join(import.meta.dirname, '../templates/embed.jmustache'), (err, data) => {
            if (!err) {
                embedJTemplate = data.toString();
            } else {
                logger.error({message: 'ERROR reading embed.jmustache', err});
            }
        });

        // fs.writeFile(filePath, data, function(err) {
        logger.info({message: 'views init complete.'});
    });
}

// Members' star ratings for the catalog gear in a list, by catalog id.
async function listRatings(library, list) {
    const ids = new Set();
    for (const cid of list.categoryIds) {
        const category = library.getCategoryById(cid);
        for (const ci of (category && category.categoryItems) || []) {
            const item = library.getItemById(ci.itemId);
            if (item && item.catalogId && isUuid(item.catalogId)) ids.add(item.catalogId);
        }
    }
    return ids.size ? ratingsFor([...ids]).catch(() => ({})) : {};
}

const renderItem = function (item, args) {
    let classes = '';
    if (args.classes) classes = args.classes;
    if (item.deleteIfEmpty) classes += ' deleteIfEmpty';

    let unit = item.authorUnit;
    if (args.unit) unit = args.unit;

    const displayWeight = weightUtils.MgToFixedWeight(item.weight, unit);

    const displayPrice = item.price ? item.price.toFixed(2) : '0.00';

    const unitSelect = renderUnitSelect(unit, args.unitSelectTemplate, item.weight);

    const starClass = item.star ? `lpStar${item.star}` : '';
    const out = {
        classes, unit, displayWeight, unitSelect, showImages: args.showImages, showPrices: args.showPrices, starClass, displayPrice, currencySymbol: args.currencySymbol,
    };
    Object.assign(out, item);
    out.imageThumbUrl = thumbnailUrl(item.imageUrl);

    // Mustache escapes HTML but not URL schemes, so drop unsafe hrefs
    // (javascript:, data:, ...) before the item name is rendered as a link.
    if (out.url && !isSafeHref(out.url)) out.url = '';
    // Catalog gear still showing the catalog's link goes through /go, which
    // picks the affiliate or plain link per reader (server/affiliate.js).
    // Absolute, because embeds render this on other sites.
    if (out.url && item.catalogId && item.catalogSync) {
        out.url = `${config.get('deployUrl')}/go/${item.catalogId}?from=list`;
        out.sponsored = true;
    }

    // Catalog gear shows what members rate it, linking to its gear page.
    const rating = args.ratings && item.catalogId && args.ratings[item.catalogId];
    out.rating = rating ? { ...rating, href: `${config.get('deployUrl')}/g/${item.catalogId}` } : null;

    // Photos and videos open in a lightbox (client/utils/lightbox.js).
    const photos = Array.isArray(item.photos) ? item.photos.filter((p) => /^\/userimages\//.test(p)) : [];
    out.photoCount = photos.length;
    out.photosJson = photos.length ? JSON.stringify(photos) : '';
    out.videoUrl = youTubeId(item.videoUrl) ? item.videoUrl : '';
    out.hasMedia = Boolean(photos.length || out.videoUrl);

    return Mustache.render(args.itemTemplate, out);
};

const renderCategory = function (category, args) {
    let items = '';
    for (const i in category.categoryItems) {
        const categoryItem = category.categoryItems[i];
        const item = category.library.getItemById(categoryItem.itemId);
        if (!item) continue; // defensive: skip a dangling itemId instead of throwing
        Object.assign(item, categoryItem);
        items += renderItem(item, args);
    }

    category.calculateSubtotal(args.listOptionalFields);
    category.subtotalWeightDisplay = weightUtils.MgToFixedWeight(category.subtotalWeight, args.totalUnit);
    category.subtotalPriceDisplay = category.subtotalPrice ? category.subtotalPrice.toFixed(2) : '0.00';
    // Mirrors displayQty in utils-mixin.js.
    category.subtotalQtyDisplay = Math.round(category.subtotalQty * 100) / 100;
    let temp = Object.assign({}, category);
    Object.assign(temp, {
        items, subtotalUnit: args.totalUnit, currencySymbol: args.currencySymbol, showPrices: args.showPrices,
        groupClass: args.groupClass || '', groupId: args.groupId || '',
    });

    return Mustache.render(args.categoryTemplate, temp);
};

const renderList = function (list, args) {
    args.showPrices = list.optionalFields.price;
    args.showImages = list.optionalFields.images;
    args.listOptionalFields = list.optionalFields;
    let out = '';
    // Category groups (List.groups): a heading over each group's categories.
    for (const block of list.groupedCategories()) {
        if (!block.group) {
            out += renderCategory(block.categories[0], args);
            continue;
        }
        let members = '';
        block.categories.forEach((category, i) => {
            members += renderCategory(category, {
                ...args, groupId: block.group.id, groupClass: i === block.categories.length - 1 ? 'wgInGroup wgGroupLast' : 'wgInGroup',
            });
        });
        const weight = block.categories.reduce((sum, c) => sum + c.subtotalWeight, 0);
        out += Mustache.render(templates.t_groupShare, {
            id: block.group.id,
            name: block.group.name || 'Group',
            count: block.categories.length,
            countLabel: block.categories.length === 1 ? 'category' : 'categories',
            weight,
            weightDisplay: weightUtils.MgToFixedWeight(weight, args.totalUnit),
            unit: args.totalUnit,
        }) + members;
    }
    return out;
};

var renderLibrary = function (library, args) {
    Object.assign(args, { itemUnit: library.itemUnit, totalUnit: library.totalUnit });
    return renderList(library.getListById(library.defaultListId), args);
};

const renderListTotals = function (list, totalsTemplate, unitSelectTemplate, unit) {
    let totalWeight = 0;
    let totalWornWeight = 0;
    let totalConsumableWeight = 0;
    let totalBaseWeight;
    let totalPackWeight;
    let totalQty = 0;
    let totalPrice = 0;
    let totalConsumablePrice = 0;
    const out = { categories: [] };

    for (const i in list.categoryIds) {
        const category = list.library.getCategoryById(list.categoryIds[i]);

        if (category) {
            category.calculateSubtotal(list.optionalFields);
            category.subtotalWeightDisplay = weightUtils.MgToFixedWeight(category.subtotalWeight, unit);
            category.subtotalUnit = unit;

            totalWeight += category.subtotalWeight;
            totalPrice += category.subtotalPrice;
            totalWornWeight += category.subtotalWornWeight;
            totalConsumableWeight += category.subtotalConsumableWeight;
            totalConsumablePrice += category.subtotalConsumablePrice;
            totalQty += category.subtotalQty;
            out.categories.push(category);
        }
    }

    totalBaseWeight = totalWeight - (totalWornWeight + totalConsumableWeight);
    totalPackWeight = totalWeight - totalWornWeight;

    // The table's rows: categories, with each group's row over its own.
    const priceText = (n) => (n ? n.toFixed(2) : '0.00');
    out.rows = [];
    for (const block of list.groupedCategories()) {
        if (block.group) {
            const weight = block.categories.reduce((sum, c) => sum + c.subtotalWeight, 0);
            const price = block.categories.reduce((sum, c) => sum + c.subtotalPrice, 0);
            out.rows.push({
                isGroup: true,
                id: block.group.id,
                name: block.group.name || 'Group',
                count: block.categories.length,
                controls: block.categories.map((c) => `total_${c.id}`).join(' '),
                displayColor: block.categories[0].displayColor,
                subtotalWeight: weight,
                subtotalWeightDisplay: weightUtils.MgToFixedWeight(weight, unit),
                subtotalUnit: unit,
                subtotalPriceDisplay: priceText(price),
            });
        }
        for (const category of block.categories) {
            out.rows.push(Object.assign(Object.create(category), {
                isGroup: false, inGroup: Boolean(block.group), groupId: block.group ? block.group.id : null, subtotalPriceDisplay: priceText(category.subtotalPrice),
            }));
        }
    }

    out.totalWeight = totalWeight;
    out.totalWeightDisplay = weightUtils.MgToFixedWeight(totalWeight, unit);
    out.totalUnit = renderUnitSelect(unit, unitSelectTemplate, totalWeight);
    out.subtotalUnit = unit;
    out.totalWornWeight = totalWornWeight;
    out.totalWornWeightDisplay = weightUtils.MgToFixedWeight(totalWornWeight, unit);
    out.totalConsumableWeight = totalConsumableWeight;
    out.totalConsumableWeightDisplay = weightUtils.MgToFixedWeight(totalConsumableWeight, unit);
    out.totalBaseWeight = totalBaseWeight;
    out.totalBaseWeightDisplay = weightUtils.MgToFixedWeight(totalBaseWeight, unit);
    out.shouldDisplayBaseWeight = totalBaseWeight !== totalWeight;
    out.totalPackWeight = totalPackWeight;
    out.totalPackWeightDisplay = weightUtils.MgToFixedWeight(totalPackWeight, unit);
    out.showPackWeight = list.optionalFields.packWeight;
    out.totalQty = totalQty;
    out.totalPrice = totalPrice;
    out.totalPriceDisplay = totalPrice ? totalPrice.toFixed(2) : '';
    out.totalConsumablePrice = totalConsumablePrice;
    out.totalConsumablePriceDisplay = totalConsumablePrice ? totalConsumablePrice.toFixed(2) : '';
    out.showPrices = list.optionalFields.price;
    out.currencySymbol = list.library.currencySymbol;
    // The ⓘ tips beside each total (client/utils/weight-terms.js).
    out.tips = Object.fromEntries(Object.entries(WEIGHT_TERMS).map(([key, t]) => [key, { ...t, about: `About ${t.label.toLowerCase()}`, id: `wgTip-${key}` }]));

    return Mustache.render(totalsTemplate, out);
};

var renderLibraryTotals = function (library, totalsTemplate, unitSelectTemplate) {
    return renderListTotals(library.getListById(library.defaultListId), totalsTemplate, unitSelectTemplate, library.totalUnit);
};

function renderUnitSelect(unit, unitSelectTemplate, weight) {
    const temp = { unit, units: [{ unit: 'oz', selected: (unit == 'oz') }, { unit: 'lb', selected: (unit == 'lb') }, { unit: 'g', selected: (unit == 'g') }, { unit: 'kg', selected: (unit == 'kg') }], weight };
    return Mustache.render(unitSelectTemplate, temp);
}

init();

// ---- the blog (server/blog.js) --------------------------------------------------

// "November 29, 2026", in the reader's language.
const longDate = (d) => {
    try {
        return new Intl.DateTimeFormat(currentT().locale || 'en', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(d));
    } catch {
        return new Date(d).toDateString();
    }
};

// A post's card, with its words for this reader.
function blogCard(row) {
    const t = currentT();
    const c = blog.cardOf(row);
    return {
        ...c,
        dateIso: c.date ? new Date(c.date).toISOString() : '',
        dateText: c.date ? longDate(c.date) : '',
        publishedText: c.date ? t('blog.published', { date: longDate(c.date) }, `Published ${longDate(c.date)}`) : '',
        minutesText: t('blog.minutes', { count: c.minutes }, `${c.minutes} min read`),
        readLabel: t('blog.read', {}, 'Read now'),
        author: c.author ? { ...c.author, byLabel: t('blog.by', { name: c.author.name }, `By ${c.author.name}`) } : null,
    };
}

const absolute = (p) => (p && p.startsWith('/') ? `${config.get('deployUrl').replace(/\/$/, '')}${p}` : p);

async function renderBlogIndex(req, res, { tag = '' } = {}) {
    const t = currentT();
    const page = Math.max(1, Math.min(500, parseInt(req.query.page, 10) || 1));
    // Page 1: the newest is the featured card, then a grid. Later pages: grids.
    const first = page === 1;
    const offset = first ? 0 : 1 + (page - 1) * blog.PAGE_SIZE;
    const { posts, total } = await blog.listPublic({ tag, perPage: first ? blog.PAGE_SIZE + 1 : blog.PAGE_SIZE, offset });
    const pages = Math.max(1, Math.ceil(Math.max(0, total - 1) / blog.PAGE_SIZE));
    if (page > pages && total) return res.redirect(302, tag ? `/blog/tag/${tag}` : '/blog');
    const cards = posts.map(blogCard);
    const tags = await blog.publicTags();
    const tagName = tag ? (tags.find((x) => x.slug === tag) || {}).tag : '';
    if (tag && !tagName) return notFound(req, res, 'No posts with that tag', '/blog', 'Read the blog');
    const base = tag ? `/blog/tag/${tag}` : '/blog';
    const at = (n) => (n === 1 ? base : `${base}?page=${n}`);
    const deployUrl = config.get('deployUrl');
    const featured = first && cards.length ? cards[0] : null;
    const grid = first ? cards.slice(1) : cards;
    const pageTitle = tag ? t('blog.tagHeading', { tag: tagName }, `Posts about ${tagName}`) : t('blog.title', {}, 'Blog: backpacking gear, trips and how-tos');
    const metaDescription = tag ? t('blog.tagMeta', { tag: tagName }, `Waymark Gear posts about ${tagName}: gear, trips and how-tos.`) : t('blog.metaDescription', {}, 'Backpacking gear reviews and comparisons, trip reports and ultralight how-tos from Waymark Gear.');
    const model = {
        ...shareHead(),
        cspNonce: NONCE_PLACEHOLDER,
        path: base,
        canonicalPath: at(page),
        pageTitle: page > 1 ? `${pageTitle} (${t('blog.page', { page, pages }, `page ${page}`)})` : pageTitle,
        metaDescription,
        ogImage: featured && featured.image ? absolute(featured.image) : '',
        kicker: t('nav.blog', {}, 'Blog'),
        heading: tag ? tagName : t('blog.heading', {}, 'From the trail'),
        lede: tag ? '' : t('blog.lede', {}, 'Gear deep dives, side-by-side comparisons, trip reports and how-tos.'),
        tags: tags.slice(0, 20).map((x) => ({ ...x, on: x.slug === tag })),
        tagSlug: tag,
        tagsLabel: t('blog.tags', {}, 'Topics'),
        allLabel: t('blog.all', {}, 'All'),
        shareLabel: t('blog.share', {}, 'Share this post'),
        readLabel: t('blog.read', {}, 'Read now'),
        featured: featured ? { ...featured, byLabel: featured.author ? featured.author.byLabel : '' } : null,
        posts: grid,
        empty: cards.length ? '' : t(tag ? 'blog.emptyTag' : 'blog.empty', {}, 'No posts yet. Check back soon.'),
        pager: pages > 1 ? true : null,
        prevPath: page > 1 ? at(page - 1) : '',
        nextPath: page < pages ? at(page + 1) : '',
        pageText: t('blog.page', { page, pages }, `Page ${page} of ${pages}`),
        pagesLabel: t('blog.pages', {}, 'Pages'),
        newerLabel: t('blog.newer', {}, 'Newer'),
        olderLabel: t('blog.older', {}, 'Older'),
        structuredData: jsonLd([
            {
                '@context': 'https://schema.org',
                '@type': 'Blog',
                name: tag ? `Waymark Gear: ${tagName}` : 'Waymark Gear blog',
                url: `${deployUrl}${base}`,
                description: metaDescription,
                blogPost: cards.map((c) => ({ '@type': 'BlogPosting', headline: c.title, url: `${deployUrl}/blog/${c.slug}`, datePublished: c.dateIso, ...(c.image ? { image: absolute(c.image) } : {}) })),
            },
            {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Waymark Gear', item: `${deployUrl}/` },
                    { '@type': 'ListItem', position: 2, name: 'Blog', item: `${deployUrl}/blog` },
                    ...(tag ? [{ '@type': 'ListItem', position: 3, name: tagName, item: `${deployUrl}${base}` }] : []),
                ],
            },
        ]),
    };
    sendFresh(res, renderPage(blogTemplate, model, {}, '/blog'));
}

router.get('/blog', async (req, res) => {
    try {
        await renderBlogIndex(req, res);
    } catch (err) {
        logWithRequest(req, { message: 'error rendering blog', err });
        res.status(500).send('An error occurred.');
    }
});

router.get('/blog/tag/:tag', async (req, res) => {
    try {
        const tag = blog.tagSlug(req.params.tag);
        if (!tag) return res.redirect(302, '/blog');
        if (tag !== req.params.tag) return res.redirect(301, `/blog/tag/${tag}`);
        await renderBlogIndex(req, res, { tag });
    } catch (err) {
        logWithRequest(req, { message: 'error rendering blog tag', err });
        res.status(500).send('An error occurred.');
    }
});

// The newest 30 posts, for feed readers.
router.get('/blog/rss.xml', async (req, res) => {
    try {
        const deployUrl = config.get('deployUrl');
        const { posts } = await blog.listPublic({ perPage: 30 });
        const x = (v) => String(v ?? '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
        const items = [];
        for (const p of posts) {
            const html = await blog.postHtml(p.content, { system: 'imperial' });
            const img = p.feature_image ? `<p><img src="${absolute(p.feature_image)}" alt="${x(p.feature_alt)}"></p>` : '';
            items.push(`<item><title>${x(p.title)}</title><link>${x(`${deployUrl}/blog/${p.slug}`)}</link><guid isPermaLink="false">${x(p.id)}</guid><pubDate>${new Date(p.published_at).toUTCString()}</pubDate>${(p.tags || []).map((tg) => `<category>${x(tg)}</category>`).join('')}<description>${x(blog.excerptOf(p))}</description><content:encoded><![CDATA[${(img + html.replace(/(src|href)="\//g, `$1="${deployUrl}/`)).replace(/]]>/g, ']]&gt;')}]]></content:encoded></item>`);
        }
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
<channel><title>Waymark Gear blog</title><link>${x(`${deployUrl}/blog`)}</link><atom:link href="${x(`${deployUrl}/blog/rss.xml`)}" rel="self" type="application/rss+xml"/><description>Backpacking gear, trips and how-tos from Waymark Gear.</description><language>en</language>${posts[0] ? `<lastBuildDate>${new Date(posts[0].published_at).toUTCString()}</lastBuildDate>` : ''}
${items.join('\n')}
</channel></rss>`;
        res.set('Cache-Control', 'public, max-age=600');
        res.type('application/rss+xml').send(xml);
    } catch (err) {
        logWithRequest(req, { message: 'error rendering blog feed', err });
        res.status(500).send('An error occurred.');
    }
});

async function renderBlogPost(req, res, row, { preview = false } = {}) {
    const t = currentT();
    const deployUrl = config.get('deployUrl');
    const card = blogCard(row);
    const shown = await blog.renderPost(row.content, { system: currentUnits(), t });
    const { html } = shown;
    const image = row.feature_image || '';
    const seoTitle = row.seo_title || row.title || 'Untitled';
    const metaDescription = row.seo_description || blog.excerptOf(row);
    const tags = (row.tags || []).map((tag) => ({ tag, slug: blog.tagSlug(tag), tone: blog.toneOf(tag) }));
    const published = row.published_at || row.updated_at;
    // A post showing live catalog data is as fresh as that data: its
    // "Updated" date is the later of its own edit and its gear's.
    const modified = new Date(Math.max(new Date(row.updated_at).getTime(), shown.dataUpdatedAt ? shown.dataUpdatedAt.getTime() : 0));
    const showUpdated = Boolean(shown.dataUpdatedAt) && modified.getTime() - new Date(published).getTime() > 24 * 60 * 60 * 1000;
    const more = preview ? [] : (await blog.morePosts(row)).map(blogCard);
    const model = {
        ...shareHead(),
        cspNonce: NONCE_PLACEHOLDER,
        path: `/blog/${row.slug}`,
        seoTitle,
        metaDescription,
        noindex: preview,
        previewNote: preview ? t('blog.preview', {}, 'Preview: only the site team can see this until the post is published.') : '',
        ogImage: image ? absolute(image) : '',
        crumbsLabel: t('blog.crumbs', {}, 'Breadcrumb'),
        blogLabel: t('nav.blog', {}, 'Blog'),
        shareLabel: t('blog.share', {}, 'Share this post'),
        moreLabel: t('blog.more', {}, 'More from the blog'),
        // Links to gear can earn a commission: said at the top, every time.
        disclosure: shown.disclose ? t('blog.disclosure', {}, 'Links to gear in this post may earn Waymark Gear a commission, which pays for the site. It never changes what we pick or how gear is ranked.') : '',
        supportersPlain: t('gear.supportersPlain', {}, 'Supporters get plain links.'),
        readLabel: t('blog.read', {}, 'Read now'),
        post: {
            slug: row.slug,
            title: row.title || 'Untitled',
            excerpt: row.excerpt,
            image,
            imageMedium: image ? image.replace(/\.webp$/, '_m.webp') : '',
            imageAlt: row.feature_alt || '',
            html,
            tags,
            firstTag: tags[0] || null,
            author: card.author,
            dateIso: new Date(published).toISOString(),
            dateText: longDate(published),
            minutesText: card.minutesText,
            updatedIso: modified.toISOString(),
            updatedText: showUpdated ? t('blog.updated', { date: longDate(modified) }, `Updated ${longDate(modified)}`) : '',
        },
        more,
        structuredData: jsonLd([
            {
                '@context': 'https://schema.org',
                '@type': 'BlogPosting',
                headline: (row.title || '').slice(0, 110),
                description: metaDescription,
                ...(image ? { image: [absolute(image)] } : {}),
                datePublished: new Date(published).toISOString(),
                dateModified: modified.toISOString(),
                mainEntityOfPage: { '@type': 'WebPage', '@id': `${deployUrl}/blog/${row.slug}` },
                ...(card.author ? { author: { '@type': 'Person', name: card.author.name, ...(card.author.url ? { url: `${deployUrl}${card.author.url}` } : {}) } } : {}),
                publisher: { '@type': 'Organization', name: 'Waymark Gear', logo: { '@type': 'ImageObject', url: `${deployUrl}/images/icon-512.png` } },
                ...(tags.length ? { keywords: tags.map((x) => x.tag).join(', ') } : {}),
                wordCount: blog.wordCount(row.content),
            },
            {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Waymark Gear', item: `${deployUrl}/` },
                    { '@type': 'ListItem', position: 2, name: 'Blog', item: `${deployUrl}/blog` },
                    { '@type': 'ListItem', position: 3, name: row.title || 'Untitled', item: `${deployUrl}/blog/${row.slug}` },
                ],
            },
            // Each gear list: the gear in it, in order.
            ...shown.lists.map((l) => ({
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                name: `${l.title} (${t(`explore.sort.${l.sort}`, {}, l.sort)})`,
                url: `${deployUrl}${l.href}`,
                numberOfItems: l.items.length,
                itemListElement: l.items.map((i, n) => ({ '@type': 'ListItem', position: n + 1, url: `${deployUrl}/g/${i.id}`, name: `${i.brand ? `${i.brand} ` : ''}${i.name}` })),
            })),
        ]),
    };
    sendFresh(res, renderPage(blogPostTemplate, model, {}, '/blog'));
}

// The owner's preview of any post, published or not. Never indexed.
router.get('/blog/preview/:id', async (req, res) => {
    try {
        const viewer = await optionalUser(req);
        if (!viewer || !isAdmin(viewer.username)) return res.redirect(302, '/blog');
        if (!isUuid(req.params.id)) return notFound(req, res, 'No such post', '/blog', 'Read the blog');
        const row = await blog.findForPreview(req.params.id);
        if (!row) return notFound(req, res, 'No such post', '/blog', 'Read the blog');
        await renderBlogPost(req, res, row, { preview: true });
    } catch (err) {
        logWithRequest(req, { message: 'error rendering blog preview', err });
        res.status(500).send('An error occurred.');
    }
});

router.get('/blog/:slug', async (req, res) => {
    try {
        const found = await blog.findPublic(String(req.params.slug).toLowerCase());
        if (!found) return notFound(req, res, 'No such post', '/blog', 'Read the blog');
        if (found.redirect) return res.redirect(301, `/blog/${found.redirect}`);
        await renderBlogPost(req, res, found.post);
    } catch (err) {
        logWithRequest(req, { message: 'error rendering blog post', err });
        res.status(500).send('An error occurred.');
    }
});

// Anything else someone opens in a browser. API calls, images and files keep
// Express's plain 404.
router.get('/{*path}', (req, res, next) => {
    if (/^\/(api|dist|og|e|userimages|\.well-known)(\/|$)/.test(req.path) || path.extname(req.path) || !req.accepts('html')) return next();
    return notFound(req, res);
});

export default router;
