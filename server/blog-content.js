// Blog post content: the editor's document (Tiptap/ProseMirror JSON) in,
// HTML out.
//
// cleanContent() keeps only what the blog allows, field by field, and is
// what gets saved. renderContent() turns a clean document into HTML,
// escaping every bit of text. Nothing a writer types is ever HTML, so
// nothing they paste can run in a reader's browser.
//
// What a post can hold:
//   paragraphs, headings (H2–H4), bold/italic/underline/strike/code, links
//   (http(s), mailto, or a path on this site), bullet and numbered lists,
//   quotes, code blocks, dividers, line breaks;
//   images (our own uploads only), with alt text and a caption;
//   YouTube videos (by video id, played from youtube-nocookie.com);
//   gear cards: one catalog item (a /g/ link) or a comparison of 2–4
//   (a /compare link), filled in with live catalog data when shown;
//   gear lists: an Explore link (/explore/tent?pitch=freestanding&sort=weight),
//   shown as a table of what matches today, up to 25.

import { escapeHtml } from '../client/utils/i18n.js';
import { youTubeVideoId, gearLink, exploreLink, UUID_RE } from '../client/utils/blog-links.js';

export { youTubeVideoId, gearLink, exploreLink };

const OUR_IMAGE = /^\/userimages\/[0-9a-f]{2}\/[0-9a-f]{16}\/[0-9a-f]{16}(?:_m)?\.webp$/;
const MAX_NODES = 5000;
const MAX_TEXT = 200000;
const MAX_DEPTH = 12;

const str = (v, max) => String(v ?? '').slice(0, max);

/** A link a post may carry: http(s), mailto, or a path on this site. */
export function safeHref(raw) {
    const s = String(raw || '').trim();
    if (!s || s.length > 2000) return '';
    if (/^\/(?!\/)/.test(s)) return s; // /explore, not //evil.example
    if (/^mailto:[^\s<>]+$/i.test(s)) return s;
    try {
        const u = new URL(s);
        return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch {
        return '';
    }
}

/** An image of ours, as its stored path ("/userimages/…") or ''. */
export function ourImage(raw) {
    let s = String(raw || '').trim();
    // Full links to this site's images save as the path.
    const m = s.match(/^https?:\/\/[^/]+(\/userimages\/.+)$/);
    if (m) s = m[1];
    return OUR_IMAGE.test(s) ? s : '';
}

const MARKS = {
    bold: () => ({}),
    italic: () => ({}),
    underline: () => ({}),
    strike: () => ({}),
    code: () => ({}),
    link: (attrs) => {
        const href = safeHref(attrs && attrs.href);
        return href ? { href } : null;
    },
};

function cleanMarks(marks) {
    if (!Array.isArray(marks)) return undefined;
    const out = [];
    for (const m of marks) {
        const make = m && MARKS[m.type];
        if (!make || out.some((x) => x.type === m.type)) continue;
        const attrs = make(m.attrs);
        if (!attrs) continue;
        out.push(Object.keys(attrs).length ? { type: m.type, attrs } : { type: m.type });
    }
    return out.length ? out : undefined;
}

// Each allowed node: what it may contain ('inline', 'block', a node type, or
// nothing), and its cleaned attributes (null drops the node).
const NODES = {
    paragraph: { content: 'inline' },
    heading: { content: 'inline', attrs: (a) => ({ level: [2, 3, 4].includes(Number(a && a.level)) ? Number(a.level) : 2 }) },
    blockquote: { content: 'block' },
    bulletList: { content: 'listItem' },
    orderedList: { content: 'listItem', attrs: (a) => ({ start: Math.max(1, Math.min(9999, Number(a && a.start) || 1)) }) },
    listItem: { content: 'block' },
    codeBlock: { content: 'text' },
    horizontalRule: {},
    image: {
        attrs: (a) => {
            const src = ourImage(a && a.src);
            return src ? { src, alt: str(a.alt, 200), caption: str(a.caption, 300) } : null;
        },
    },
    youtube: {
        attrs: (a) => {
            const id = youTubeVideoId(a && (a.videoId || a.src));
            return id ? { videoId: id, caption: str(a.caption, 300) } : null;
        },
    },
    gearList: {
        attrs: (a) => {
            const link = exploreLink(a && a.href);
            if (!link) return null;
            return { href: link.href, limit: Math.max(3, Math.min(25, Math.round(Number(a.limit) || 10))) };
        },
    },
    gearCard: {
        attrs: (a) => {
            const ids = [...new Set((Array.isArray(a && a.ids) ? a.ids : []).map(String).filter((id) => UUID_RE.test(id)))].slice(0, 4);
            if (!ids.length) return null;
            return { ids, mode: ids.length > 1 ? 'compare' : 'item' };
        },
    },
};
const BLOCK = new Set(['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'codeBlock', 'horizontalRule', 'image', 'youtube', 'gearCard', 'gearList']);

/**
 * The editor's document with only what the blog allows: unknown nodes,
 * marks and attributes dropped, links and images checked, sizes capped.
 */
export function cleanContent(doc) {
    const budget = { nodes: 0, text: 0 };
    const kids = cleanChildren(doc && doc.type === 'doc' ? doc.content : [], 'block', budget, 0);
    return { type: 'doc', content: kids };
}

function cleanChildren(list, allowed, budget, depth) {
    if (!Array.isArray(list) || depth > MAX_DEPTH) return [];
    const out = [];
    for (const n of list) {
        if (!n || typeof n !== 'object' || ++budget.nodes > MAX_NODES) continue;
        if (allowed === 'inline') {
            if (n.type === 'text') {
                const text = str(n.text, Math.max(0, MAX_TEXT - budget.text));
                if (!text) continue;
                budget.text += text.length;
                const marks = cleanMarks(n.marks);
                out.push(marks ? { type: 'text', text, marks } : { type: 'text', text });
            } else if (n.type === 'hardBreak') {
                out.push({ type: 'hardBreak' });
            }
            continue;
        }
        if (allowed === 'text') {
            if (n.type === 'text' && n.text) {
                const text = str(n.text, Math.max(0, MAX_TEXT - budget.text));
                budget.text += text.length;
                if (text) out.push({ type: 'text', text });
            }
            continue;
        }
        const ok = allowed === 'block' ? BLOCK.has(n.type) : n.type === allowed;
        // A list item may also start a nested list.
        const spec = ok && NODES[n.type];
        if (!spec) continue;
        const node = { type: n.type };
        if (spec.attrs) {
            const attrs = spec.attrs(n.attrs || {});
            if (!attrs) continue;
            node.attrs = attrs;
        }
        if (spec.content) {
            const content = cleanChildren(n.content, spec.content, budget, depth + 1);
            // Lists and quotes with nothing in them go; an empty paragraph stays (spacing).
            if (!content.length && ['bulletList', 'orderedList', 'listItem', 'blockquote'].includes(n.type)) continue;
            if (content.length) node.content = content;
        }
        out.push(node);
    }
    return out;
}

// ---- reading -----------------------------------------------------------------

function walk(nodes, fn) {
    for (const n of nodes || []) {
        fn(n);
        if (n.content) walk(n.content, fn);
    }
}

/** Every catalog id the post's gear cards show. */
export function gearIds(doc) {
    const ids = new Set();
    walk(doc && doc.content, (n) => {
        if (n.type === 'gearCard') for (const id of n.attrs.ids) ids.add(id);
    });
    return [...ids];
}

/** The post's gear lists: [{ href, limit }]. */
export function gearLists(doc) {
    const out = [];
    walk(doc && doc.content, (n) => {
        if (n.type === 'gearList') out.push(n.attrs);
    });
    return out;
}

/** The Explore sections the post's gear lists come from ('shelter'...). */
export function exploreSlugs(doc) {
    return [...new Set(gearLists(doc).map((l) => l.href.match(/^\/explore\/([a-z0-9-]+)/)[1]))];
}

/** Whether the post shows live catalog data (cards or lists). */
export const hasLiveData = (doc) => gearIds(doc).length > 0 || gearLists(doc).length > 0;

/** The post as plain text: for the excerpt when there isn't one, and reading time. */
export function plainText(doc) {
    const parts = [];
    const blockText = (n) => {
        const t = [];
        walk(n.content, (c) => { if (c.type === 'text') t.push(c.text); });
        return t.join('');
    };
    for (const n of (doc && doc.content) || []) {
        if (['paragraph', 'heading', 'codeBlock'].includes(n.type)) parts.push(blockText(n));
        else if (['blockquote', 'bulletList', 'orderedList'].includes(n.type)) walk(n.content, (c) => { if (c.type === 'paragraph') parts.push(blockText(c)); });
    }
    return parts.filter(Boolean).join('\n');
}

/** Minutes to read: 230 words a minute, and a few seconds a picture. */
export function readingMinutes(doc) {
    const words = plainText(doc).split(/\s+/).filter(Boolean).length;
    let pictures = 0;
    walk(doc && doc.content, (n) => { if (n.type === 'image' || n.type === 'gearCard' || n.type === 'gearList') pictures++; });
    return Math.max(1, Math.round(words / 230 + pictures * 0.1));
}

/** The first image in the post, for a post with no featured image. */
export function firstImage(doc) {
    let found = '';
    walk(doc && doc.content, (n) => { if (!found && n.type === 'image') found = n.attrs.src; });
    return found;
}

// ---- HTML ----------------------------------------------------------------------

const e = escapeHtml;

function renderMarks(text, marks) {
    let html = e(text);
    for (const m of marks || []) {
        if (m.type === 'bold') html = `<strong>${html}</strong>`;
        else if (m.type === 'italic') html = `<em>${html}</em>`;
        else if (m.type === 'underline') html = `<u>${html}</u>`;
        else if (m.type === 'strike') html = `<s>${html}</s>`;
        else if (m.type === 'code') html = `<code>${html}</code>`;
        else if (m.type === 'link') {
            const external = !m.attrs.href.startsWith('/');
            html = `<a href="${e(m.attrs.href)}"${external ? ' target="_blank" rel="noopener"' : ''}>${html}</a>`;
        }
    }
    return html;
}

/**
 * The post's HTML. gearCard(attrs) returns a card's HTML (the server fills
 * it with catalog data; '' leaves it out). Headings get ids, for links to a
 * section.
 */
export function renderContent(doc, { gearCard = () => '', gearList = () => '' } = {}) {
    const usedIds = new Set();
    const anchor = (text) => {
        const base = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'section';
        let id = base;
        for (let i = 2; usedIds.has(id); i++) id = `${base}-${i}`;
        usedIds.add(id);
        return id;
    };
    const inline = (nodes) => (nodes || []).map((n) => (n.type === 'hardBreak' ? '<br>' : renderMarks(n.text, n.marks))).join('');
    const block = (n) => {
        switch (n.type) {
        case 'paragraph': return `<p>${inline(n.content)}</p>`;
        case 'heading': {
            const text = (n.content || []).map((c) => c.text || '').join('');
            return `<h${n.attrs.level} id="${anchor(text)}">${inline(n.content)}</h${n.attrs.level}>`;
        }
        case 'blockquote': return `<blockquote>${blocks(n.content)}</blockquote>`;
        case 'bulletList': return `<ul>${blocks(n.content)}</ul>`;
        case 'orderedList': return `<ol${n.attrs.start > 1 ? ` start="${n.attrs.start}"` : ''}>${blocks(n.content)}</ol>`;
        case 'listItem': return `<li>${blocks(n.content)}</li>`;
        case 'codeBlock': return `<pre><code>${e((n.content || []).map((c) => c.text).join(''))}</code></pre>`;
        case 'horizontalRule': return '<hr>';
        case 'image': {
            const medium = n.attrs.src.replace(/(?:_m)?\.webp$/, '_m.webp');
            const full = n.attrs.src.replace(/_m\.webp$/, '.webp');
            const img = `<img src="${e(full)}" srcset="${e(medium)} 800w, ${e(full)} 1600w" sizes="(max-width: 760px) 100vw, 720px" alt="${e(n.attrs.alt)}" loading="lazy" decoding="async">`;
            return `<figure class="wgPostImage">${img}${n.attrs.caption ? `<figcaption>${e(n.attrs.caption)}</figcaption>` : ''}</figure>`;
        }
        case 'youtube': {
            const id = e(n.attrs.videoId);
            const title = n.attrs.caption ? e(n.attrs.caption) : 'YouTube video';
            return `<figure class="wgPostVideo"><div class="wgPostVideoFrame"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="${title}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${n.attrs.caption ? `<figcaption>${e(n.attrs.caption)}</figcaption>` : ''}</figure>`;
        }
        case 'gearCard': return gearCard(n.attrs) || '';
        case 'gearList': return gearList(n.attrs) || '';
        default: return '';
        }
    };
    const blocks = (nodes) => (nodes || []).map(block).join('');
    return blocks(doc && doc.content);
}
