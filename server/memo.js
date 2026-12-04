// A result worked out at most once per `ttlMs` in this process, shared by
// every request in the meantime (including ones that arrive while it's still
// being worked out). For public pages that are the same for everyone, so a
// busy homepage costs one set of queries a minute, not one per visitor.
// A failure isn't kept: the next request tries again.

import config from 'config';

const entries = new Map();

/** How long the homepage's shared parts are kept, in ms (config homeCache.seconds). */
export function homeTtl() {
    return (config.has('homeCache.seconds') ? Number(config.get('homeCache.seconds')) : 60) * 1000;
}

export function memo(key, ttlMs, fn, now = Date.now()) {
    const hit = entries.get(key);
    if (hit && (hit.pending || now - hit.at < ttlMs)) return hit.promise;
    const entry = { at: now, pending: true, promise: null };
    entry.promise = Promise.resolve().then(fn).then((value) => {
        entry.pending = false;
        entry.at = Date.now();
        return value;
    }, (err) => {
        if (entries.get(key) === entry) entries.delete(key);
        throw err;
    });
    entries.set(key, entry);
    // Bounded: a long tail of query strings can't grow it without end.
    if (entries.size > 500) entries.delete(entries.keys().next().value);
    return entry.promise;
}

/** Forget one key, every key starting with a prefix, or (no argument) all. */
export function forget(prefix) {
    if (prefix === undefined) return entries.clear();
    for (const key of [...entries.keys()]) if (key.startsWith(prefix)) entries.delete(key);
}
