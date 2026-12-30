import http from 'http';

import config from 'config';
import express from 'express';
import { v4 as uuidv4 } from 'uuid';

import knex from './server/db.js';
import { logger } from './server/log.js';
import endpoints from './server/endpoints.js';
import moderationEndpoints from './server/moderation-endpoints.js';
import apiEndpoints from './server/api.js';
import apiV1 from './server/api-v1.js';
import mcp from './server/mcp.js';
import oauth from './server/oauth.js';
import billing, { webhookHandler as stripeWebhook } from './server/billing.js';
import signupOffer from './server/signup-offer.js';
import uploadLimits from './server/upload-limits.js';
import affiliate from './server/affiliate.js';
import brands from './server/brands.js';
import team from './server/team.js';
import { languageMiddleware, languageRouter } from './server/i18n.js';
import headTags, { injectHeadTags, loadHeadTags } from './server/head-tags.js';
import { scheduleImageCleanup } from './server/image-gc.js';
import { scheduleSitemap, buildSitemap } from './server/sitemap.js';
import { schedulePackUpdatePrune } from './server/activity.js';
import { scheduleCommunityWeights } from './server/community-weights.js';
import { startViewPruning } from './server/kit-views.js';
import { backfillBoardChecks } from './server/kits.js';
import { loadLibrary } from './server/library-store.js';
import googleAuth from './server/google.js';
import views, { hasBuiltAssets } from './server/views.js';
import { authRateLimit, cspNonce, securityHeaders } from './server/security.js';
import blogRouter, { onPublicChange as onBlogChange } from './server/blog.js';

// Backstop: a rejected promise that escapes a handler (e.g. a transient DB
// error on a detached async call) would otherwise terminate the process on
// modern Node. Log it and keep serving.
process.on('unhandledRejection', (err) => {
    logger.error({ message: 'Unhandled promise rejection', err: { message: err?.message, stack: err?.stack } });
});

// Apply pending schema migrations before taking traffic. Knex's lock table
// makes this safe when several instances start together.
if (config.get('migrateOnStart')) {
    const [batch, applied] = await knex.migrate.latest();
    if (applied.length) {
        logger.info({ message: `Applied migrations (batch ${batch})`, migrations: applied });
    }
}

const app = express();
app.disable('x-powered-by');

// Trust exactly as many X-Forwarded-For hops as there are proxies in front of
// node (config trustProxy / TRUST_PROXY; default 1, for nginx). Trusting more
// than that lets the client pick its own req.ip: anyone could forge the
// address in the access log below, and the per-IP rate limit would be a header
// away from useless. Exposed directly with no proxy, set it to 0; with a CDN
// ahead of nginx, 2. The Docker install uses 2: Caddy only keeps a forwarded
// address that comes from Cloudflare (deploy/Caddyfile), so the second hop is
// either Cloudflare's view of the visitor or the visitor themselves.
app.set('trust proxy', Number(config.get('trustProxy')));

app.use((req, res, next) => {
    req.uuid = uuidv4();
    const startTime = Date.now();
    res.on('finish', () => {
        logger.info({
            requestid: req.uuid,
            'remote-addr': req.ip,
            method: req.method,
            'http-version': `${req.httpVersionMajor}.${req.httpVersionMinor}`,
            'user-agent': req.headers['user-agent'],
            url: req.originalUrl,
            status: res.statusCode,
            referrer: req.headers.referer || req.headers.referrer,
            'content-length': res.getHeader('content-length'),
            'response-time': Date.now() - startTime,
            username: req.lighterpackusername,
        });
    });
    next();
});

// Liveness/readiness for Docker and load balancers. Answers before any other
// middleware so a probe never touches sessions or static files.
app.get('/healthz', async (_req, res) => {
    try {
        await knex.raw('select 1');
        res.set('Cache-Control', 'no-store').json({ status: 'ok' });
    } catch {
        res.status(503).set('Cache-Control', 'no-store').json({ status: 'unavailable' });
    }
});

app.use(cspNonce);
app.use(securityHeaders({ enforceCsp: hasBuiltAssets }));

const oneDay = 86400000;

app.use((req, _res, next) => {
    req.cookies = {};
    for (const part of (req.headers.cookie || '').split(';')) {
        const [key, ...val] = part.trim().split('=');
        if (!key) continue;
        try {
            req.cookies[decodeURIComponent(key)] = decodeURIComponent(val.join('='));
        } catch {
            // A malformed %-sequence in someone else's cookie on this domain
            // shouldn't turn every request into a 500.
        }
    }
    next();
});

// The whole library travels in one request (see /saveLibrary), so this has
// to stay generous; 10mb is far above any real library and far below the
// 50mb this used to allow.
const bodyLimit = config.get('jsonBodyLimit');
// Stripe signs the exact bytes it sends, so this one reads the raw body.
app.post('/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), stripeWebhook);
// A catalog import carries the whole CSV (up to 25,000 rows), so it gets more.
app.use('/api/admin/catalog/import', express.json({ limit: config.get('catalogImportBodyLimit') }));
app.use(express.json({ limit: bodyLimit }));
app.use(express.urlencoded({ extended: true, limit: bodyLimit }));

app.use(authRateLimit());

// Built files have a hash of their contents in the name, so a browser can keep
// them for good; a new build uses new names.
app.use('/dist/assets', express.static(`${import.meta.dirname}/public/dist/assets/`, { maxAge: 365 * oneDay, immutable: true }));
app.use(express.static(`${import.meta.dirname}/public/`, { maxAge: oneDay }));

// The reader's language, for the rest of the request (server/i18n.js).
app.use(languageMiddleware);

// The owner's verification <meta> tags (Owner → Revenue), in every page.
await loadHeadTags();
app.use(injectHeadTags);

const server = http.createServer(app);

// Dev without a build: run Vite in-process so its modules and HMR socket share
// this origin. A production box with a failed build must fall through to the
// broken-asset path rather than quietly start compiling source on demand.
if (!hasBuiltAssets && config.get('environment') !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
        root: import.meta.dirname,
        appType: 'custom',
        server: { middlewareMode: true, hmr: { server } },
    });
    app.use(vite.middlewares);
}

app.use('/', apiV1);
app.use('/', mcp);
app.use('/', oauth);
app.use('/', billing);
app.use('/', signupOffer);
app.use('/', uploadLimits);
app.use('/', affiliate);
app.use('/', brands);
app.use('/', blogRouter);
app.use('/', team);
app.use('/', languageRouter);
app.use('/', headTags);
app.use('/', endpoints);
app.use('/', moderationEndpoints);
app.use('/', apiEndpoints);
app.use('/', googleAuth);
app.use('/', views);

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const status = err.status || err.statusCode || 500;
    logger.error({
        requestid: req.uuid,
        message: 'Unhandled request error',
        status,
        err: { message: err.message, stack: err.stack, type: err.type },
        url: req.originalUrl,
        method: req.method,
    });
    if (res.headersSent) return;
    if (status === 413) {
        return res.status(413).json({ message: 'That request is too large.' });
    }
    if (status < 500) {
        return res.status(status).json({ message: 'Invalid request.' });
    }
    return res.status(500).json({ message: 'An unexpected error occurred.' });
});

logger.info({ message: 'Starting up Waymark Gear...' });
server.listen(config.get('port'), () => {
    logger.info({ message: `Listening on ${config.get('port')}` });
});

// Once a day: delete stored images nothing refers to any more.
scheduleImageCleanup(knex, logger);

// Once a day: the Follow timeline's pack-update history, kept 12 months.
schedulePackUpdatePrune(logger);

// Lists published before the Lightest board's Gear check: check them once.
backfillBoardChecks(loadLibrary, logger)
    .then((n) => n && logger.info({ message: `Lightest board: checked lists for ${n} owners` }))
    .catch((err) => logger.error({ message: 'board check backfill failed', err }));

// Once a day (and just after start): rebuild sitemap.xml.
scheduleSitemap(knex, logger);

// A blog post published, unpublished or renamed: rebuild the sitemap soon
// (several changes in a row, once).
let blogSitemapTimer = null;
onBlogChange(() => {
    clearTimeout(blogSitemapTimer);
    blogSitemapTimer = setTimeout(() => {
        buildSitemap(knex).catch((err) => logger.error({ message: 'sitemap rebuild after a blog change failed', err }));
    }, 5000);
    blogSitemapTimer.unref?.();
});

// Once a day (and just after start): catalog gear's community weights.
scheduleCommunityWeights(logger);
startViewPruning();

// Docker and most process managers send SIGTERM and wait a few seconds before
// killing. Stop accepting connections, let in-flight saves finish, close the
// pool, then exit.
let shuttingDown = false;
function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ message: `${signal} received, shutting down` });
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close(async () => {
        await knex.destroy().catch(() => {});
        process.exit(0);
    });
    server.closeIdleConnections();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
