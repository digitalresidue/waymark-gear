// JSON API for the gear catalog, Explore, and the site owner's screens.
//
// Public:  GET /api/config, /api/catalog, /api/catalog/categories,
//          /api/explore/featured, /api/explore/spotlight, /api/explore/kits, /api/explore/common
// Owner:   /api/admin/catalog (CRUD, CSV import/export), /api/admin/kits

import { memo, homeTtl } from './memo.js';
import { recentViews as kitViews, recordView } from './kit-views.js';
import express from 'express';
import { needsApproval, requestApproval, registerAction, BIG_IMPORT_ROWS } from './team.js';

import * as catalog from './catalog.js';
import { libraryForExternalId } from './library-store.js';
import { Library } from '../client/dataTypes.js';
import * as kits from './kits.js';
import config from 'config';
import rateLimit from 'express-rate-limit';
import {
    authenticateAdmin, authenticateUser, authenticateModerator, optionalUser, isAdmin, isModerator, isOwner,
} from './auth.js';
import * as comments from './comments.js';
import * as follows from './follows.js';
import { bodyStats, saveBodyStats } from './body-stats.js';
import * as activity from './activity.js';
import * as tickets from './tickets.js';
import * as plans from './shared-lists.js';
import * as trips from './trips.js';
import * as reviews from './reviews.js';
import * as ratings from './ratings.js';
import { listInsights } from './insights.js';
import * as tokens from './tokens.js';
import * as trails from './trails.js';
import { openStream } from './live.js';
import { LibraryError } from './library-store.js';
import { forgetUserPages } from './page-cache.js';
import { KINDS as NOTIFY_KINDS, preferences as notifyPreferences, cleanPreferences } from './notify.js';
import { mailEnabled } from './mail.js';
import knex from './db.js';
import { youTubeId, TRIP_TYPES } from '../client/utils/gear-meta.js';
import { SPEC_FIELDS } from '../client/utils/gear-specs.js';
import { PARENTS } from '../client/utils/explore.js';
import { profileForEditing, updateProfile, ProfileError } from './profiles.js';
import { googleEnabled } from './google.js';
import { logWithRequest, logger } from './log.js';
import { importRateLimit, ImportError } from './lighterpack.js';
import { importFromLink } from './import-links.js';
import { absoluteImageUrl, copyRemoteImage, isLocalImage, localImagePath, localizeCatalogImages, remoteCatalogImageCount, RemoteImageError, storeCopy, MAX_BYTES as REMOTE_MAX_BYTES } from './remote-image.js';
import fs from 'node:fs';
import formidable from 'formidable';
import { sniffImage } from './images.js';
import { saveBadges, fetchMissingBadges, badgesFor, domainOf } from './shops.js';
import { uploadRefusal } from './upload-limits.js';

const router = express.Router();

// Owner endpoints that change data only accept JSON. Browsers can't send a
// cross-site JSON body without a CORS preflight this server never answers,
// which closes off form-based request forgery on top of SameSite cookies.
function requireJson(req, res, next) {
    if (!req.is('application/json')) {
        return res.status(415).json({ message: 'Send JSON.' });
    }
    next();
}

const admin = (handler) => (req, res) => authenticateAdmin(req, res, async (req, res, user) => {
    try {
        await handler(req, res, user);
    } catch (err) {
        logWithRequest(req, { message: 'admin api error', url: req.originalUrl, err });
        if (!res.headersSent) res.status(500).json({ message: 'An error occurred.' });
    }
});

const pub = (handler) => async (req, res) => {
    try {
        await handler(req, res);
    } catch (err) {
        logWithRequest(req, { message: 'api error', url: req.originalUrl, err });
        if (!res.headersSent) res.status(500).json({ message: 'An error occurred.' });
    }
};

const validClass = (c) => kits.WEIGHT_CLASSES.some((w) => w.id === c);

// ---- your profile ----------------------------------------------------------

const signedIn = (handler) => (req, res) => authenticateUser(req, res, async (req, res, user) => {
    try {
        await handler(req, res, user);
    } catch (err) {
        if (err instanceof ProfileError) return res.status(400).json({ message: err.message, field: err.field });
        if (err instanceof LibraryError) return res.status(400).json({ message: err.message });
        if (err instanceof comments.CommentError || err instanceof follows.FollowError || err instanceof activity.ActivityError || err instanceof tickets.TicketError || err instanceof plans.PlanError
            || err instanceof trips.TripError || err instanceof reviews.ReviewError || err instanceof tokens.TokenError || err instanceof trails.TrailError) {
            return res.status(err.status).json({ message: err.message });
        }
        logWithRequest(req, { message: 'api error', url: req.originalUrl, err });
        if (!res.headersSent) res.status(500).json({ message: 'An error occurred.' });
    }
});

router.get('/api/profile', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json(await profileForEditing(user));
}));

router.put('/api/profile', requireJson, signedIn(async (req, res, user) => {
    res.json(await updateProfile(user, req.body || {}));
}));

// Body stats for the calorie estimates: the owner's only, never shown to
// anyone else (server/body-stats.js).
router.get('/api/body-stats', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store, private');
    res.json(await bodyStats(user));
}));

router.put('/api/body-stats', requireJson, signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store, private');
    res.json(await saveBodyStats(user, req.body || {}));
}));

// ---- comments, shakedowns, notifications ----------------------------------

const commentLimit = config.get('rateLimit').enabled
    ? rateLimit({
        windowMs: 10 * 60 * 1000,
        limit: 20,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        handler: (req, res, _next, options) => res.status(options.statusCode).json({ message: "You're commenting fast. Give it a few minutes." }),
    })
    : (_req, _res, next) => next();

router.get('/api/kits/:id/comments', pub(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        res.json(await comments.listComments(String(req.params.id), await optionalUser(req)));
    } catch (err) {
        if (err instanceof comments.CommentError) return res.status(err.status).json({ message: err.message });
        throw err;
    }
}));

router.post('/api/kits/:id/comments', requireJson, commentLimit, signedIn(async (req, res, user) => {
    res.status(201).json(await comments.addComment(user, String(req.params.id), req.body || {}));
}));

router.patch('/api/comments/:id', requireJson, signedIn(async (req, res, user) => {
    res.json(await comments.editComment(user, req.params.id, req.body && req.body.body));
}));

router.delete('/api/comments/:id', signedIn(async (req, res, user) => {
    res.json(await comments.deleteComment(user, req.params.id));
}));

router.post('/api/comments/:id/report', requireJson, commentLimit, signedIn(async (req, res, user) => {
    res.json(await comments.reportComment(user, req.params.id, req.body && req.body.reason));
}));

router.get('/api/notifications', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json(await comments.notificationsFor(user, req.query.limit));
}));

router.post('/api/notifications/read', requireJson, signedIn(async (req, res, user) => {
    res.json(await comments.markNotificationsRead(user));
}));

const moderator = (handler) => (req, res) => authenticateModerator(req, res, async (req, res, user) => {
    try {
        await handler(req, res, user);
    } catch (err) {
        if (err instanceof comments.CommentError || err instanceof tickets.TicketError) return res.status(err.status).json({ message: err.message });
        logWithRequest(req, { message: 'moderation api error', url: req.originalUrl, err });
        if (!res.headersSent) res.status(500).json({ message: 'An error occurred.' });
    }
});

router.get('/api/moderation/comments', moderator(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ reports: await comments.openReports() });
}));

router.post('/api/moderation/comments/:id', requireJson, moderator(async (req, res, user) => {
    res.json(await comments.moderateComment(user, req.params.id, String((req.body && req.body.action) || '')));
}));

// ---- follows, votes, settings, tickets, videos (Phase 4) ------------------

const publicJson = (handler) => pub(async (req, res) => {
    try {
        await handler(req, res);
    } catch (err) {
        if (err.status && err.message) return res.status(err.status).json({ message: err.message });
        throw err;
    }
});

// Who's looking, for the header on cached server pages (client/social.js).
// Never cached: the pages are shared, this answer isn't.
router.get('/api/viewer', publicJson(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const user = await optionalUser(req);
    if (!user) return res.json({ username: null, isAdmin: false, isModerator: false });
    // Their chart style, so shared lists draw the way they chose in the app.
    const settings = await knex('library_settings').where({ user_id: user.user_id }).first('preferences').catch(() => null);
    const prefs = settings && settings.preferences ? (typeof settings.preferences === 'string' ? JSON.parse(settings.preferences) : settings.preferences) : {};
    res.json({ username: user.username, avatarUrl: user.avatar_url || '', isAdmin: isAdmin(user.username), isModerator: isModerator(user.username), isOwner: isOwner(user.username), canFollowFeed: activity.canFollowFeed(user), canReview: reviews.canReview(user), chartStyle: prefs.chartStyle || null });
}));

router.get('/api/users/:username/follow', publicJson(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await follows.followState(await optionalUser(req), req.params.username));
}));

router.post('/api/users/:username/follow', requireJson, commentLimit, signedIn(async (req, res, user) => {
    res.json(await follows.follow(user, req.params.username));
}));

router.delete('/api/users/:username/follow', signedIn(async (req, res, user) => {
    res.json(await follows.unfollow(user, req.params.username));
}));

router.get('/api/following', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json({ following: await follows.followingList(user) });
}));

// ---- Follow: the activity timeline (server/activity.js) ------------------

router.get('/api/activity', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json(await activity.timeline(user, { before: req.query.before, limit: req.query.limit }));
}));

router.get('/api/activity/discover', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json(await activity.discover(user, { q: req.query.q }));
}));

router.get('/api/activity/settings', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    const own = await activity.settings(user);
    res.json({ ...own, earlyAccess: activity.followFeedEarly(user), ...(isOwner(user.username) ? { feed: await activity.followFeedState() } : {}) });
}));

router.put('/api/activity/settings', requireJson, signedIn(async (req, res, user) => {
    res.json(await activity.saveSettings(user, req.body || {}));
}));

// Owner only: who gets Follow: { stage: owner|supporters|everyone }
// (server/early-access.js), or the older { open: true|false }.
router.put('/api/owner/follow-feed', requireJson, signedIn(async (req, res, user) => {
    if (!isOwner(user.username)) return res.status(403).json({ message: 'Owner access only.' });
    const body = req.body || {};
    res.json(body.stage !== undefined ? await activity.setFollowFeedStage(String(body.stage)) : await activity.setFollowFeedOpen(Boolean(body.open)));
}));

router.get('/api/kits/:id/votes', pub(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const viewer = await optionalUser(req);
    res.json(await kits.voteSummary(String(req.params.id), viewer && viewer.user_id));
}));

router.post('/api/kits/:id/vote', requireJson, commentLimit, signedIn(async (req, res, user) => {
    const result = await kits.castVote(user, String(req.params.id), req.body && req.body.value);
    if (result.error) return res.status(result.status).json({ message: result.error });
    res.json(result);
}));

// The Lightest board, for a list's owner: where it stands, and "Still
// carrying this".
router.get('/api/kits/:id/board', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    const result = await kits.boardStatus(user, String(req.params.id));
    if (result.error) return res.status(result.status).json({ message: result.error });
    res.json(result);
}));

router.post('/api/kits/:id/still-carrying', requireJson, commentLimit, signedIn(async (req, res, user) => {
    const result = await kits.stillCarrying(user, String(req.params.id));
    if (result.error) return res.status(result.status).json({ message: result.error });
    res.json(result);
}));

router.get('/api/notifications/settings', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    const prefs = notifyPreferences(user);
    res.json({
        emailAvailable: mailEnabled(),
        kinds: Object.entries(NOTIFY_KINDS).map(([kind, spec]) => ({ kind, label: spec.label, ...prefs[kind] })),
    });
}));

router.put('/api/notifications/settings', requireJson, signedIn(async (req, res, user) => {
    const prefs = cleanPreferences(req.body && req.body.prefs);
    const anyEmail = Object.values(prefs).some((p) => p.email);
    await knex('users').where({ user_id: user.user_id }).update({ notify_prefs: JSON.stringify(prefs), notify_email: anyEmail });
    res.json({ ok: true });
}));

router.put('/api/preferences', requireJson, signedIn(async (req, res, user) => {
    const theme = req.body && req.body.theme;
    if (!['system', 'light', 'dark'].includes(theme)) return res.status(400).json({ message: 'Theme is system, light or dark.' });
    await knex('users').where({ user_id: user.user_id }).update({ theme_pref: theme });
    res.json({ theme });
}));

const ticketLimit = config.get('rateLimit').enabled
    ? rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 10,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        handler: (req, res, _next, options) => res.status(options.statusCode).json({ message: "You've sent a lot of reports. Try again later." }),
    })
    : (_req, _res, next) => next();

router.post('/api/tickets', requireJson, ticketLimit, publicJson(async (req, res) => {
    res.status(201).json(await tickets.fileTicket(await optionalUser(req), req.body || {}));
}));

router.get('/api/staff/tickets', moderator(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await tickets.listTickets({ status: String(req.query.status || 'active') }));
}));

router.patch('/api/staff/tickets/:id', requireJson, moderator(async (req, res) => {
    res.json(await tickets.updateTicket(req.params.id, req.body || {}));
}));

// A gear video was opened in the lightbox: count it. One count per IP per
// video per hour is plenty precise for "how often is this watched".
const recentViews = new Map();
router.post('/api/videos/:id/view', pub(async (req, res) => {
    const id = youTubeId(`https://youtu.be/${req.params.id}`);
    if (!id) return res.status(404).json({ message: 'Unknown video.' });
    const key = `${req.ip}|${id}`;
    const now = Date.now();
    let row;
    if ((recentViews.get(key) || 0) > now - 60 * 60 * 1000) {
        row = await knex('video_views').where({ video_id: id }).first();
    } else {
        recentViews.set(key, now);
        if (recentViews.size > 50000) recentViews.clear();
        [row] = await knex('video_views').insert({ video_id: id, views: 1 })
            .onConflict('video_id').merge({ views: knex.raw('video_views.views + 1') }).returning('*');
    }
    res.json({ views: row ? Number(row.views) : 0 });
}));

// ---- planning together (Phase 5) -------------------------------------------

router.get('/api/live', signedIn(async (req, res, user) => {
    openStream(req, res, user);
}));

router.get('/api/plans', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json({ sharedWithMe: await plans.sharedWithMe(user) });
}));

router.get('/api/plan/:owner/:listId', signedIn(async (req, res, user) => {
    const { owner, list, role } = await plans.planAccess(user, req.params.owner, req.params.listId);
    const { sync_token: syncToken } = await knex('users').where({ user_id: owner.user_id }).first('sync_token');
    res.set('Cache-Control', 'no-store');
    res.json({
        owner: owner.username,
        listId: Number(list.id),
        role,
        syncToken: Number(syncToken),
        members: await plans.members(owner.user_id, list.id),
        library: await plans.loadPlan(owner.user_id, list.id),
    });
}));

router.post('/api/plan/:owner/:listId/changes', requireJson, signedIn(async (req, res, user) => {
    const { owner, list } = await plans.planAccess(user, req.params.owner, req.params.listId);
    const result = await plans.applyPlanChanges(owner.user_id, list.id, req.body && req.body.changes);
    forgetUserPages(owner.user_id);
    plans.announceLibraryChange(owner.user_id, owner.username, user.username).catch(() => {});
    res.json(result);
}));

router.get('/api/plan/:owner/:listId/members', signedIn(async (req, res, user) => {
    const { owner, list } = await plans.planAccess(user, req.params.owner, req.params.listId);
    res.set('Cache-Control', 'no-store');
    res.json({ members: await plans.members(owner.user_id, list.id) });
}));

router.post('/api/plan/:owner/:listId/members', requireJson, signedIn(async (req, res, user) => {
    const { list, role } = await plans.planAccess(user, req.params.owner, req.params.listId);
    if (role !== 'owner') return res.status(403).json({ message: 'Only the list owner can invite people.' });
    res.json({ members: await plans.invite(user, list.id, req.body && req.body.username) });
}));

router.delete('/api/plan/:owner/:listId/members/:username', signedIn(async (req, res, user) => {
    res.json({ members: await plans.removeMember(user, req.params.owner, req.params.listId, req.params.username) });
}));

// ---- trip journals and gear reviews (Phase 6) ------------------------------

router.get('/api/trips', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json({ trips: await trips.myTrips(user) });
}));

router.post('/api/trips', requireJson, signedIn(async (req, res, user) => {
    res.status(201).json(await trips.createTrip(user, req.body || {}));
}));

// Anyone may read a trip they're allowed to see; the owner gets it for editing.
router.get('/api/trips/:id', publicJson(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const viewer = await optionalUser(req);
    const view = await trips.viewTrip(req.params.id, viewer);
    if (!view) return res.status(404).json({ message: 'That trip could not be found.' });
    const { ownerId, ...rest } = view;
    res.json({ ...rest, mine: Boolean(viewer && viewer.user_id === ownerId) });
}));

router.put('/api/trips/:id', requireJson, signedIn(async (req, res, user) => {
    res.json(await trips.updateTrip(user, req.params.id, req.body || {}));
}));

router.delete('/api/trips/:id', signedIn(async (req, res, user) => {
    res.json(await trips.deleteTrip(user, req.params.id));
}));

router.post('/api/trips/:id/entries', requireJson, signedIn(async (req, res, user) => {
    res.status(201).json(await trips.addEntry(user, req.params.id, req.body || {}));
}));

router.put('/api/trips/:id/entries/:entryId', requireJson, signedIn(async (req, res, user) => {
    res.json(await trips.updateEntry(user, req.params.id, req.params.entryId, req.body || {}));
}));

router.delete('/api/trips/:id/entries/:entryId', signedIn(async (req, res, user) => {
    res.json(await trips.deleteEntry(user, req.params.id, req.params.entryId));
}));

router.get('/api/users/:username/trips', publicJson(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const owner = await knex('users').whereRaw('lower(username) = ?', [String(req.params.username).toLowerCase()]).first('user_id');
    if (!owner) return res.status(404).json({ message: 'No such hiker.' });
    res.json({ trips: await trips.tripsOnProfile(owner.user_id, await optionalUser(req)) });
}));

router.get('/api/reviews', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ reviews: await reviews.latestReviews({ limit: req.query.limit }) });
}));

router.get('/api/reviews/ratings', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    res.json(await reviews.ratingsFor(String(req.query.ids || '').split(',').slice(0, 200)));
}));

// What to review next (reviewers only): most-carried gear they haven't reviewed.
router.get('/api/reviews/suggestions', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json({ items: await reviews.reviewSuggestions(user, req.query.limit) });
}));

router.get('/api/catalog/:id/reviews', pub(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await reviews.reviewsFor(String(req.params.id), await optionalUser(req)));
}));

router.post('/api/catalog/:id/reviews', requireJson, commentLimit, signedIn(async (req, res, user) => {
    res.json(await reviews.saveReview(user, String(req.params.id), req.body || {}));
}));

router.delete('/api/reviews/:id', signedIn(async (req, res, user) => {
    res.json(await reviews.deleteReview(user, req.params.id));
}));

router.post('/api/reviews/:id/moderate', requireJson, signedIn(async (req, res, user) => {
    res.json(await reviews.moderateReview(user, req.params.id, String((req.body && req.body.action) || '')));
}));

// ---- gear insights (Phase 7) -----------------------------------------------

// Lighter alternatives and favorites for the rows of one list. Works without
// an account, like the rest of the editor.
router.post('/api/insights', requireJson, pub(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await listInsights(req.body && req.body.items));
}));

// ---- API tokens (Phase 7) ----------------------------------------------------

router.get('/api/tokens', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json({ tokens: await tokens.listTokens(user) });
}));

router.post('/api/tokens', requireJson, signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.status(201).json(await tokens.createToken(user, { name: req.body && req.body.name, scope: req.body && req.body.scope }));
}));

router.delete('/api/tokens/:id', signedIn(async (req, res, user) => {
    res.json(await tokens.revokeToken(user, req.params.id));
}));

// ---- trails (Phase 8) -----------------------------------------------------------

router.get('/api/trails/search', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ trails: await trails.searchTrails(String(req.query.q || '').slice(0, 80), req.query.limit) });
}));

router.get('/api/trails/top', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ trails: await trails.topTrails(req.query.limit) });
}));

// A trail the list's name points to, to suggest tagging it.
router.get('/api/trails/match', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ trail: await trails.matchName(String(req.query.name || '').slice(0, 300)) });
}));

router.get('/api/trails/mine', signedIn(async (req, res, user) => {
    res.set('Cache-Control', 'no-store');
    res.json({ trails: await trails.myTrails(user.user_id) });
}));

const trailAdmin = (handler) => admin(async (req, res, user) => {
    try {
        await handler(req, res, user);
    } catch (err) {
        if (err instanceof trails.TrailError) return res.status(err.status).json({ message: err.message });
        throw err;
    }
});

router.get('/api/admin/trails', trailAdmin(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ trails: await trails.ownerTrails(), suggestions: await trails.suggestions() });
}));

router.post('/api/admin/trails', requireJson, trailAdmin(async (req, res) => {
    res.status(201).json({ id: await trails.createTrail(req.body || {}) });
}));

router.put('/api/admin/trails/:id', requireJson, trailAdmin(async (req, res) => {
    res.json({ id: await trails.updateTrail(req.params.id, req.body || {}) });
}));

router.delete('/api/admin/trails/:id', trailAdmin(async (req, res, user) => {
    if (needsApproval(user)) {
        const t = await knex('trails').where({ id: Number(req.params.id) || 0 }).first('id', 'name');
        if (!t) return res.status(404).json({ message: 'No such trail.' });
        return requestApproval(req, res, user, 'trail.delete', { id: t.id }, `Delete trail: ${t.name}`);
    }
    res.json(await trails.deleteTrail(req.params.id));
}));
registerAction('trail.delete', (p) => trails.deleteTrail(p.id), (p) => `Trail #${p.id}`);

router.post('/api/admin/trails/suggestions/:action', requireJson, trailAdmin(async (req, res) => {
    const name = String((req.body && req.body.name) || '').trim();
    if (!name) return res.status(400).json({ message: 'Which suggestion?' });
    if (req.params.action === 'approve') return res.json({ id: await trails.approveSuggestion(name, req.body || {}) });
    if (req.params.action === 'merge') return res.json({ id: await trails.mergeSuggestion(name, req.body && req.body.trailId) });
    if (req.params.action === 'ignore') return res.json(await trails.ignoreSuggestion(name));
    res.status(404).json({ message: 'Unknown action.' });
}));

// ---- public ----------------------------------------------------------------

// Read a public list from another app by its share link (LighterPack or
// PackWizard). Returns the parsed list; the browser adds it to the library
// like any other edit, so this works the same for signed-in and account-less
// users. Photos are copied only for someone signed in (they own the copies).
const importLink = async (req, res) => {
    try {
        const owner = await optionalUser(req);
        const list = await importFromLink(String((req.body && req.body.url) || '').slice(0, 500), {
            owner: owner ? owner.user_id : null,
            log: (err) => logWithRequest(req, { message: 'import photo copy failed', err }),
        });
        res.set('Cache-Control', 'no-store');
        res.json(list);
    } catch (err) {
        if (err instanceof ImportError) return res.status(err.status).json({ message: err.message });
        logWithRequest(req, { message: 'list import error', err });
        res.status(500).json({ message: 'An error occurred.' });
    }
};
router.post('/api/import/link', requireJson, importRateLimit(), importLink);
// The original name, kept for anything already calling it.
router.post('/api/import/lighterpack', requireJson, importRateLimit(), importLink);

router.get('/api/config', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ googleEnabled: googleEnabled(), weightClasses: kits.WEIGHT_CLASSES.map(({ id, label, range }) => ({ id, label, range })) });
});

// Sub-items a search can ask for (?pack_type=fastpack, ?water_type=bottle).
const SUBTYPE_KEYS = PARENTS.filter((p) => p.subtypes).map((p) => p.subtypes);
function subtypeQuery(query) {
    for (const key of SUBTYPE_KEYS) {
        const value = String(query[key] || '');
        if (value && SPEC_FIELDS[key].options.some(([v]) => v === value)) return { key, value };
    }
    return null;
}

router.get('/api/catalog', pub(async (req, res) => {
    const ids = req.query.ids ? String(req.query.ids).split(',').slice(0, 200) : undefined;
    const result = await catalog.search({
        q: String(req.query.q || '').slice(0, 200),
        category: String(req.query.category || '').slice(0, 80),
        // ?categories=Top Quilt,Underquilt,Sleeping Bag: any of them (a parent group).
        categories: req.query.categories ? String(req.query.categories).split(',').map((c) => c.trim()).filter(Boolean).slice(0, 100) : null,
        limit: req.query.limit,
        offset: req.query.offset,
        ids,
        // spec_pitch=freestanding, spec_trail_weight_max=2lb... (catalog.specFilters)
        specs: catalog.specFilters(req.query),
        // A search puts the gear members rate best first; ?sort=name keeps A-Z.
        sort: req.query.sort === 'name' ? '' : (req.query.q || req.query.sort === 'rating' ? 'rating' : ''),
        // ?pack_type=fastpack or ?water_type=bottle with the parent's ?categories=: one of its sub-items.
        subtype: subtypeQuery(req.query),
    });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ ...result, items: result.items.map(catalog.publicEntry) });
}));

// Star ratings: anyone can see them; signed-in members rate (1-5, or 0 to
// take theirs back). One per person per item.
router.get('/api/catalog/:id/rating', pub(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
        res.json(await ratings.ratingFor(String(req.params.id), await optionalUser(req)));
    } catch (err) {
        if (err instanceof ratings.RatingError) return res.status(err.status).json({ message: err.message });
        throw err;
    }
}));

router.post('/api/catalog/:id/rating', requireJson, commentLimit, signedIn(async (req, res, user) => {
    try {
        res.json(await ratings.rate(user, String(req.params.id), req.body && req.body.stars));
    } catch (err) {
        if (err instanceof ratings.RatingError) return res.status(err.status).json({ message: err.message });
        throw err;
    }
}));

router.get('/api/catalog/categories', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    const categories = await catalog.categories();
    // Pack's sub-items (Packs, Fastpacks...), for the pickers' second row.
    res.json({ categories, subtypes: await catalog.subtypes(categories) });
}));

router.get('/api/explore/featured', pub(async (req, res) => {
    const weightClass = String(req.query.class || 'ul');
    if (!validClass(weightClass)) return res.status(400).json({ message: 'Unknown weight class.' });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ kits: await kits.featuredKits({ weightClass, limit: req.query.limit }) });
}));

// The homepage hero's kit, rotating every few hours (kits.spotlightKit).
// Cached until the pick changes, at most five minutes.
router.get('/api/explore/spotlight', pub(async (req, res) => {
    // The same pick for everyone until it changes: worked out once a minute.
    const { kit, endsAt } = await memo(`spotlight:${kits.spotlightWindow().index}`, homeTtl(), () => kits.spotlightKit());
    const left = Math.max(0, Math.floor((endsAt.getTime() - Date.now()) / 1000));
    res.set('Cache-Control', `public, max-age=${Math.min(300, left)}`);
    res.json({ kit, until: endsAt.toISOString() });
}));

router.get('/api/explore/kits', pub(async (req, res) => {
    const weightClass = req.query.class ? String(req.query.class) : undefined;
    if (weightClass && !validClass(weightClass)) return res.status(400).json({ message: 'Unknown weight class.' });
    // "Following" is personal: never cached, needs a signed-in reader.
    let followerId = null;
    if (req.query.following === '1') {
        const viewer = await optionalUser(req);
        if (!viewer) return res.status(401).json({ message: 'Sign in to see hikers you follow.' });
        followerId = viewer.user_id;
        res.set('Cache-Control', 'no-store');
    } else {
        res.set('Cache-Control', 'public, max-age=60');
    }
    const options = {
        followerId,
        weightClass,
        q: String(req.query.q || '').slice(0, 200),
        shakedownOnly: req.query.shakedown === '1',
        tripType: TRIP_TYPES.includes(req.query.trip) ? req.query.trip : undefined,
        sort: String(req.query.sort || 'featured'),
        limit: req.query.limit,
        offset: req.query.offset,
    };
    // Public, unsearched pages (the homepage's shakedown requests, Explore's
    // first pages) are the same for everyone: once a minute.
    if (followerId || options.q) return res.json(await kits.listKits(options));
    const key = `kits:${JSON.stringify({ ...options, followerId: undefined, q: undefined })}`;
    res.json(await memo(key, homeTtl(), () => kits.listKits(options)));
}));

// The homepage's discovery sections in one request: busiest trails, the
// newest reviews, brands (cottage makers first), and the top and lightest
// kits. Each part is on its own: one failing leaves the rest. Cached a
// minute, like the other public lists.
// Two full rows of the homepage's 7-across brand grid.
const HOME_BRANDS = 14;
router.get('/api/home', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    // Worked out once a minute for everyone (server/memo.js): the Top and
    // Lightest boards rank every published pack, too much for every visit.
    res.json(await memo('home', homeTtl(), () => homeData(req)));
}));

async function homeData(req) {
    const safe = (p, fallback) => p.catch((err) => {
        logWithRequest(req, { message: 'home section failed', err });
        return fallback;
    });
    const [topTrails, trailStats, latest, brandRows, top, light] = await Promise.all([
        safe(trails.topTrails(12), []),
        safe(trails.packStats(), new Map()),
        safe(reviews.latestReviews({ limit: 6 }), []),
        safe(knex('brands').where({ status: 'published' }).orderBy([{ column: 'cottage', order: 'desc' }, { column: 'updated_at', order: 'desc' }]).limit(HOME_BRANDS)
            .select('id', 'name', 'logo_url', 'cottage', 'gear_types'), []),
        safe(kits.listKits({ sort: 'top', limit: 3 }), { kits: [] }),
        safe(kits.listKits({ sort: 'light', limit: 12 }), { kits: [] }),
    ]);
    return {
        trails: topTrails.map((t) => ({
            slug: t.slug, name: t.name, short: t.short, region: t.region, lengthMi: t.lengthMi, count: t.count,
            classes: (trailStats.get(t.id) || {}).classes || null,
            avgBaseWeightMg: (trailStats.get(t.id) || {}).avgBaseWeightMg || null,
        })),
        reviews: latest.map((r) => ({
            id: r.id, rating: r.rating, title: r.title, body: String(r.body || '').slice(0, 220), author: r.author,
            displayName: r.displayName, staff: r.staff, createdAt: r.createdAt, item: r.item,
        })),
        brands: brandRows.map((b) => ({ id: b.id, name: b.name, logoUrl: b.logo_url, cottage: b.cottage, gearTypes: b.gear_types || [] })),
        leaders: {
            // "Top" only ranks lists people have actually voted up.
            top: (top.kits || []).filter((k) => k.score > 0),
            // An empty list isn't "lightest".
            light: (light.kits || []).filter((k) => k.baseWeightMg > 0).slice(0, 3),
        },
    };
}

router.get('/api/explore/common/categories', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    const limit = Math.min(Number(req.query.limit) || 12, 30);
    res.json({ categories: await memo(`common-cats:${limit}`, homeTtl() * 5, () => kits.commonCategories({ limit })) });
}));

router.get('/api/explore/common', pub(async (req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    // Counts every pack's gear: once every five minutes per category.
    const category = String(req.query.category || '').slice(0, 80);
    const limit = Math.min(Number(req.query.limit) || 10, 50);
    res.json(await memo(`common:${limit}:${category}`, homeTtl() * 5, () => kits.commonGear({ category, limit })));
}));

// A published pack's page was opened (a beacon from the page, so views count
// even when the page itself came from Cloudflare's cache). Never waits on the
// database; nothing to say back.
router.post('/api/kits/:externalId/view', (req, res) => {
    res.set('Cache-Control', 'no-store');
    recordView(req, req.params.externalId);
    res.status(204).end();
});

// A shared list as data, for "Copy to my lists". Anything with a share link
// is already viewable by anyone holding it, so this exposes nothing more.
router.get('/api/kits/:externalId', pub(async (req, res) => {
    const id = String(req.params.externalId).trim().slice(0, 40);
    const row = await libraryForExternalId(id);
    if (!row) return res.status(404).json({ message: 'That list could not be found.' });
    const library = new Library();
    library.load(await catalog.applyCatalog(row.library));
    const list = library.lists.find((l) => l.externalId === id);
    if (!list) return res.status(404).json({ message: 'That list could not be found.' });
    const categories = list.categoryIds.map((cid) => library.getCategoryById(cid)).filter(Boolean).map((c) => ({
        name: c.name,
        items: c.categoryItems.map((ci) => {
            const item = library.getItemById(ci.itemId);
            if (!item) return null;
            return {
                name: item.name,
                description: item.description,
                weight: item.weight,
                authorUnit: item.authorUnit,
                price: item.price,
                url: item.url,
                imageUrl: item.imageUrl,
                catalogId: item.catalogId || '',
                qty: ci.qty,
                worn: ci.worn,
                consumable: ci.consumable,
            };
        }).filter(Boolean),
    }));
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ name: list.name, username: row.username, categories });
}));

// ---- images pasted as links: copied here, never hotlinked -----------------

// A few per minute per person is plenty for pasting photos by hand.
const copyBudget = new Map();
function copyAllowed(userId) {
    const now = Date.now();
    const recent = (copyBudget.get(userId) || []).filter((t) => t > now - 60000);
    if (recent.length >= 20) return false;
    recent.push(now);
    copyBudget.set(userId, recent);
    return true;
}

router.post('/api/images/copy', requireJson, signedIn(async (req, res, user) => {
    const url = String((req.body && req.body.url) || '').trim();
    // Already one of ours (its path, or its full link on this site).
    const own = localImagePath(url);
    if (own) return res.json({ imageUrl: own });
    if (!copyAllowed(user.user_id)) return res.status(429).json({ message: 'That\'s a lot of images at once; try again in a minute.' });
    const refused = uploadRefusal(user);
    if (refused) return res.status(refused.status).json({ message: refused.message });
    try {
        res.json(await copyRemoteImage(url, user.user_id));
    } catch (err) {
        if (err instanceof RemoteImageError) return res.status(400).json({ message: err.message });
        throw err;
    }
}));

// Catalog photos: a pasted link is copied before the item is saved.
async function localizeCatalogPhoto(value) {
    if (!value.image_url || isLocalImage(value.image_url)) return null;
    try {
        value.image_url = (await copyRemoteImage(value.image_url, 'site')).imageUrl;
        return null;
    } catch (err) {
        if (err instanceof RemoteImageError) return `Couldn't copy the photo: ${err.message}`;
        throw err;
    }
}

// Shop badges and site icons for an item's Where to buy (server/shops.js).
// Given badges are saved now (so the editor can say if one failed); missing
// ones are fetched in the background.
async function afterShopsSaved(req, item, badges) {
    const log = (err) => logWithRequest(req, { message: 'shop badge', err });
    const failed = badges && badges.length ? await saveBadges(badges, { log }) : [];
    const domains = [domainOf(item.url), ...(item.shops || []).map((x) => x.domain)];
    fetchMissingBadges(domains, { log }).catch(log);
    return failed.map((f) => `Couldn't copy the badge for ${f.domain}: ${f.error}`);
}

// ---- owner: catalog ----------------------------------------------------------

router.get('/api/admin/catalog', admin(async (req, res) => {
    const status = ['published', 'draft'].includes(req.query.status) ? req.query.status : 'all';
    const found = await catalog.search({
        q: String(req.query.q || '').slice(0, 200),
        category: String(req.query.category || '').slice(0, 80),
        status,
        limit: req.query.limit || 100,
        offset: req.query.offset,
        specs: catalog.specFilters(req.query),
    });
    // Each shop's current badge, for the editor.
    const badges = await badgesFor(found.items.flatMap((x) => (x.shops || []).map((y) => y.domain)));
    // Photos copied here as full links, as the editor shows and saves them.
    found.items = found.items.map((x) => ({
        ...x,
        imageUrl: absoluteImageUrl(x.imageUrl),
        shops: (x.shops || []).map((y) => ({ ...y, badgeUrl: (badges.get(y.domain) || {}).badgeUrl || '' })),
    }));
    res.json(found);
}));

router.get('/api/admin/catalog/categories', admin(async (req, res) => {
    res.json({ categories: await catalog.categories({ includeDrafts: true }) });
}));

router.post('/api/admin/catalog', requireJson, admin(async (req, res, user) => {
    const { value, errors, badges } = catalog.validateEntry(req.body || {});
    if (errors.length) return res.status(400).json({ errors });
    const photoError = await localizeCatalogPhoto(value);
    if (photoError) return res.status(400).json({ errors: [photoError] });
    try {
        const item = await catalog.create(value);
        logWithRequest(req, { message: 'catalog item created', id: item.id, username: user.username });
        return res.status(201).json({ item, warnings: await afterShopsSaved(req, item, badges) });
    } catch (err) {
        if (err.code === '23505') return res.status(400).json({ errors: ['That SKU is already in the catalog.'] });
        throw err;
    }
}));

router.put('/api/admin/catalog/:id', requireJson, admin(async (req, res, user) => {
    const { value, errors, badges } = catalog.validateEntry(req.body || {});
    if (errors.length) return res.status(400).json({ errors });
    const photoError = await localizeCatalogPhoto(value);
    if (photoError) return res.status(400).json({ errors: [photoError] });
    try {
        const item = await catalog.update(req.params.id, value);
        if (!item) return res.status(404).json({ message: 'Not found.' });
        logWithRequest(req, { message: 'catalog item updated', id: item.id, username: user.username });
        return res.json({ item, warnings: await afterShopsSaved(req, item, badges) });
    } catch (err) {
        if (err.code === '23505') return res.status(400).json({ errors: ['That SKU is already in the catalog.'] });
        throw err;
    }
}));

router.delete('/api/admin/catalog/:id', admin(async (req, res, user) => {
    if (needsApproval(user)) {
        const item = catalog.isUuid(req.params.id) && await knex('catalog_items').where({ id: req.params.id }).first('id', 'name', 'brand');
        if (!item) return res.status(404).json({ message: 'Not found.' });
        return requestApproval(req, res, user, 'catalog.delete', { id: item.id }, `Delete gear: ${[item.brand, item.name].filter(Boolean).join(' ')}`);
    }
    const removed = await catalog.remove(req.params.id);
    if (!removed) return res.status(404).json({ message: 'Not found.' });
    logWithRequest(req, { message: 'catalog item deleted', id: req.params.id, username: user.username });
    res.json({ message: 'success' });
}));

const csvHeaders = (res, filename) => {
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="${filename}"`);
    res.set('Cache-Control', 'no-store');
};

router.get('/api/admin/catalog/export.csv', admin(async (req, res) => {
    const { items } = await catalog.search({ status: 'all', limit: 200, offset: 0 });
    // search() caps a page at 200; walk the rest.
    let all = items;
    for (let offset = 200; all.length === offset; offset += 200) {
        const next = await catalog.search({ status: 'all', limit: 200, offset });
        all = all.concat(next.items);
        if (!next.items.length) break;
    }
    csvHeaders(res, `waymark-catalog-${new Date().toISOString().slice(0, 10)}.csv`);
    const badges = await badgesFor(all.flatMap((i) => (i.shops || []).map((x) => x.domain)));
    res.send(catalog.toCsv(all, badges));
}));

router.get('/api/admin/catalog/template.csv', admin(async (req, res) => {
    csvHeaders(res, 'waymark-catalog-template.csv');
    res.send(catalog.templateCsv());
}));

router.post('/api/admin/catalog/import/preview', requireJson, admin(async (req, res) => {
    const plan = await catalog.planImport(String(req.body?.csv || ''));
    if (plan.error) return res.status(400).json({ message: plan.error });
    // The client doesn't need the parsed values back, only what will happen.
    res.json({
        summary: plan.summary,
        rows: plan.rows.map(({ line, action, name, errors }) => ({ line, action, name, errors })),
    });
}));

// Apply a catalog CSV, then fetch shop badges and copy photos in the
// background. Used directly, and when the owner approves an admin's import.
async function applyCatalogImport(csv, log) {
    const { badges, domains, ...result } = await catalog.applyImport(csv);
    if (result.error) return result;
    const shopLog = (err) => log({ message: 'shop badge', err });
    saveBadges(badges || [], { log: shopLog })
        .then(() => fetchMissingBadges(domains || [], { log: shopLog }))
        .catch(shopLog);
    localizeCatalogImages(knex, { log: (err) => log({ message: 'catalog photo copy failed', err }) })
        .catch((err) => log({ message: 'catalog photo copy failed', err }));
    return result;
}
registerAction('catalog.import', async (p, owner) => {
    const result = await applyCatalogImport(p.csv, (entry) => logger.error({ ...entry, username: owner.username }));
    if (result.error) throw new Error(result.error);
}, (p) => `${p.rows} rows changed: ${p.summary.new} new, ${p.summary.update} updated`);
registerAction('catalog.delete', async (p) => {
    if (!(await catalog.remove(p.id))) throw new Error('That gear is already gone.');
}, (p) => `Gear ${p.id}`);

router.post('/api/admin/catalog/import/apply', requireJson, admin(async (req, res, user) => {
    const csv = String(req.body?.csv || '');
    if (needsApproval(user)) {
        const plan = await catalog.planImport(csv);
        if (plan.error) return res.status(400).json({ message: plan.error });
        const rows = plan.summary.new + plan.summary.update;
        if (rows >= BIG_IMPORT_ROWS) {
            return requestApproval(req, res, user, 'catalog.import', { csv, rows, summary: plan.summary },
                `Catalog import: ${plan.summary.new} new, ${plan.summary.update} updated`);
        }
    }
    const result = await applyCatalogImport(csv, (entry) => logWithRequest(req, entry));
    if (result.error) return res.status(400).json({ message: result.error });
    logWithRequest(req, { message: 'catalog import applied', summary: result.summary, username: user.username });
    res.json(result);
}));

router.get('/api/admin/catalog/remote-images', admin(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ remaining: await remoteCatalogImageCount(knex) });
}));

// Upload a photo for catalog gear, for when its site won't let us download
// it (a bot check, say). Stored like a copy: site content, within 512×512.
// With ?id=, it becomes that item's photo at once; without, the editor gets
// the link to save with the form.
const CATALOG_PHOTO_BYTES = REMOTE_MAX_BYTES;
router.post('/api/admin/catalog/photo', admin(async (req, res, user) => {
    let files;
    try {
        [, files] = await formidable({ maxFileSize: CATALOG_PHOTO_BYTES, maxFiles: 1 }).parse(req);
    } catch (err) {
        return res.status(err.httpCode === 413 ? 413 : 400).json({ message: err.httpCode === 413 ? 'That photo is too large (12 MB max).' : 'That upload didn\'t come through. Try again.' });
    }
    const file = files && (files.image || [])[0];
    if (!file) return res.status(400).json({ message: 'Choose a photo to upload.' });
    let buf;
    try {
        buf = fs.readFileSync(file.filepath);
    } finally {
        fs.rmSync(file.filepath, { force: true });
    }
    const sniffed = sniffImage(buf);
    if (!sniffed) return res.status(400).json({ message: 'That file isn\'t a JPEG, PNG or WebP image.' });
    const { imageUrl } = await storeCopy(buf, sniffed, 'site');
    const id = req.query.id ? String(req.query.id) : null;
    if (id && !catalog.isUuid(id)) return res.status(404).json({ message: 'That gear is gone.' });
    if (id) {
        const n = await knex('catalog_items').where({ id }).update({ image_url: imageUrl, updated_at: knex.fn.now() });
        if (!n) return res.status(404).json({ message: 'That gear is gone.' });
        logWithRequest(req, { message: 'catalog photo uploaded', id, username: user.username });
    }
    res.json({ imageUrl, url: absoluteImageUrl(imageUrl) });
}));

router.post('/api/admin/catalog/remote-images/copy', admin(async (req, res) => {
    const result = await localizeCatalogImages(knex, { log: (err) => logWithRequest(req, { message: 'catalog photo copy failed', err }) });
    res.json({ ...result, remaining: await remoteCatalogImageCount(knex) });
}));

// ---- owner: featured kits -----------------------------------------------------

router.get('/api/admin/kits', admin(async (req, res) => {
    const weightClass = req.query.class && validClass(req.query.class) ? req.query.class : undefined;
    const result = await kits.listKits({
        weightClass,
        q: String(req.query.q || '').slice(0, 200),
        featuredOnly: req.query.featured === '1',
        limit: req.query.limit || 50,
        offset: req.query.offset,
    });
    // Views in the last 30 days: what the homepage's daily picks rank by.
    const views = await kitViews(result.kits.map((k) => k.externalId));
    res.json({ ...result, kits: result.kits.map((k) => ({ ...k, views: views.get(k.externalId) || 0 })) });
}));

router.put('/api/admin/kits/:externalId', requireJson, admin(async (req, res, user) => {
    const kit = await kits.setFeatured(req.params.externalId, {
        featured: req.body?.featured,
        featuredRank: req.body?.featuredRank,
    });
    if (!kit) return res.status(404).json({ message: 'Not found.' });
    logWithRequest(req, { message: 'kit featured flag changed', externalId: kit.externalId, featured: kit.featured, username: user.username });
    res.json({ kit });
}));

export default router;
