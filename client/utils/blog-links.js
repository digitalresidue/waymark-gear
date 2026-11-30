// Links a blog post turns into something richer (the editor,
// client/views/owner-blog-edit.vue, and the server, server/blog-content.js):
// a YouTube link becomes a video, a link to gear on this site a gear card.

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** A YouTube video id from an id or any YouTube link; '' otherwise. */
export function youTubeVideoId(raw) {
    const s = String(raw || '').trim();
    if (YT_ID.test(s)) return s;
    try {
        const u = new URL(s);
        const host = u.hostname.replace(/^(www|m)\./, '');
        let id = '';
        if (host === 'youtu.be') id = u.pathname.slice(1);
        else if (['youtube.com', 'youtube-nocookie.com', 'music.youtube.com'].includes(host)) {
            id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/) || [])[1] || '';
        }
        return YT_ID.test(id) ? id : '';
    } catch {
        return '';
    }
}

/**
 * A gear card from a link to this site: /g/<id> is one item, /compare?ids=a,b
 * a comparison. null for anything else.
 */
export function gearLink(raw, siteHosts = []) {
    let u;
    try {
        u = new URL(String(raw || '').trim(), 'https://local.invalid');
    } catch {
        return null;
    }
    const local = u.hostname === 'local.invalid' || siteHosts.includes(u.hostname.replace(/^www\./, ''));
    if (!local) return null;
    const one = u.pathname.match(/^\/g\/([0-9a-f-]{36})\/?$/i);
    if (one && UUID_RE.test(one[1])) return { ids: [one[1].toLowerCase()], mode: 'item' };
    if (u.pathname.replace(/\/$/, '') === '/compare') {
        const ids = [...new Set(String(u.searchParams.get('ids') || '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => UUID_RE.test(s)))].slice(0, 4);
        if (ids.length) return { ids, mode: ids.length > 1 ? 'compare' : 'item' };
    }
    return null;
}


/**
 * A live list from an Explore link on this site: /explore/<section>?<filters>.
 * { href } (a path, normalised) or null. The filters are whatever Explore
 * takes; the server reads them the same way Explore does.
 */
export function exploreLink(raw, siteHosts = []) {
    let u;
    try {
        u = new URL(String(raw || '').trim(), 'https://local.invalid');
    } catch {
        return null;
    }
    const local = u.hostname === 'local.invalid' || siteHosts.includes(u.hostname.replace(/^www\./, ''));
    const m = u.pathname.match(/^\/explore\/([a-z0-9-]{1,80})\/?$/);
    if (!local || !m) return null;
    const query = u.searchParams.toString();
    if (query.length > 1000) return null;
    return { href: `/explore/${m[1]}${query ? `?${query}` : ''}` };
}
