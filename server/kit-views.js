// Pack views (kit_views): counted when someone opens a published pack's page
// (/r/:id), once per visitor per pack per day, leaving out bots, link
// previews and prefetches. The page reports the view itself (a beacon to
// POST /api/kits/:id/view, client/social.js), so views still count when
// Cloudflare serves the page from its cache, and only browsers that run the
// page's script count. What the homepage's daily picks rank by
// (kits.featuredKits), and the owner's Featured kits page shows.

import crypto from 'node:crypto';
import knex from './db.js';

export const VIEW_DAYS = 30;
const KEEP_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

// Crawlers, link unfurlers and scripts. A browser always sends a user agent.
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|skype|curl|wget|python|go-http|java\/|okhttp|axios|node-fetch|headless|lighthouse|pingdom|uptime|monitor/i;

/** Is this request a person opening the page (not a bot, preview or prefetch)? */
export function isHumanView(req) {
    const ua = String((req.get && req.get('user-agent')) || '');
    if (!ua || BOT_RE.test(ua)) return false;
    const purpose = String((req.get && (req.get('sec-purpose') || req.get('purpose') || req.get('x-moz'))) || '').toLowerCase();
    if (purpose.includes('prefetch') || purpose.includes('prerender')) return false;
    return req.method === 'POST' || req.method === 'GET';
}

// Visitors seen today, as hashes (no addresses kept), so a reload doesn't
// count again. Cleared when the day changes; capped so it can't grow forever.
let seenDay = -1;
let seen = new Set();
const SEEN_MAX = 500_000;

/** A key for this visitor, pack and day; null once already counted today. */
export function firstViewToday(req, externalId, now = Date.now()) {
    const day = Math.floor(now / DAY_MS);
    if (day !== seenDay || seen.size > SEEN_MAX) {
        seenDay = day;
        seen = new Set();
    }
    const who = `${req.ip || ''}|${(req.get && req.get('user-agent')) || ''}`;
    const key = crypto.createHash('sha1').update(`${who}|${externalId}|${day}`).digest('base64');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
}

/** Count a view of a pack page. Fire and forget: a page never waits on it. */
export function recordView(req, externalId) {
    const id = String(externalId || '').slice(0, 40);
    if (!id || !isHumanView(req) || !firstViewToday(req, id)) return;
    // Only published packs are counted; a private share link isn't.
    knex.raw(`
        insert into kit_views (external_id, day, views)
        select ?, current_date, 1 where exists (select 1 from public_kits where external_id = ?)
        on conflict (external_id, day) do update set views = kit_views.views + 1`, [id, id])
        .catch(() => {});
}

/** Views in the last 30 days for these packs: Map external_id → views. */
export async function recentViews(externalIds) {
    if (!externalIds.length) return new Map();
    const rows = await knex('kit_views').whereIn('external_id', externalIds)
        .whereRaw(`day > current_date - ${VIEW_DAYS}`)
        .groupBy('external_id').select('external_id').sum({ views: 'views' });
    return new Map(rows.map((r) => [r.external_id, Number(r.views)]));
}

/** Drop rows past what any ranking reads. Once a day. */
export function startViewPruning() {
    const run = () => knex('kit_views').whereRaw(`day < current_date - ${KEEP_DAYS}`).del().catch(() => {});
    setTimeout(run, 60_000).unref();
    setInterval(run, DAY_MS).unref();
}

/** For tests: forget who was seen today. */
export function resetSeen() {
    seenDay = -1;
    seen = new Set();
}
