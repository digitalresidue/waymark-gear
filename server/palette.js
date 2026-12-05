// Colour test: lets the owner (or anyone with the link) try the "trail"
// palette (client/css/_palette-trail.scss) on the real site before it's
// switched on for everyone. ?palette=trail on any page remembers it in this
// browser (a cookie); ?palette=classic goes back. Every HTML page then gets
// data-palette="trail" on its <html>, server pages and the app alike.

export const PALETTES = ['trail'];
const COOKIE = 'wg_palette';

function readCookie(req) {
    const m = /(?:^|;\s*)wg_palette=([a-z]+)/.exec(String(req.headers.cookie || ''));
    return m && PALETTES.includes(m[1]) ? m[1] : null;
}

/** Add data-palette to an HTML document's <html> tag (no-op if it has one). */
export function withPalette(html, palette) {
    if (!palette || typeof html !== 'string' || /<html[^>]*\sdata-palette=/i.test(html)) return html;
    return html.replace(/<html(\s|>)/i, `<html data-palette="${palette}"$1`);
}

export function paletteMiddleware(req, res, next) {
    const asked = typeof req.query.palette === 'string' ? req.query.palette : null;
    let palette = readCookie(req);
    if (asked && (PALETTES.includes(asked) || asked === 'classic')) {
        palette = asked === 'classic' ? null : asked;
        if (palette) res.cookie(COOKIE, palette, { path: '/', maxAge: 365 * 24 * 3600 * 1000, sameSite: 'lax' });
        else res.clearCookie(COOKIE, { path: '/' });
    }
    if (!palette) return next();
    // A page in another palette isn't the shared one: keep it out of caches.
    res.set('Vary', 'Cookie');
    const send = res.send.bind(res);
    res.send = (body) => {
        if (typeof body === 'string' && body.includes('<html') && /html/.test(String(res.get('Content-Type') || 'text/html'))) {
            res.set('Cache-Control', 'private, no-store');
            return send(withPalette(body, palette));
        }
        return send(body);
    };
    next();
}
