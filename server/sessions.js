// Signed-in browsers: one row in `sessions` each, so a phone and a laptop
// stay signed in side by side.
//
// Only the sha256 of a session token is stored; the token itself lives in
// the browser's `lp` cookie, so a leaked database dump can't be replayed.
// A session ends when its browser signs out, when it's `sessionDays` old
// (the cookie's own lifetime), or when every session of the account is ended:
// a new password, a moderator's "Clear session", or "Sign out other devices".

import crypto from 'node:crypto';

import config from 'config';

import knex from './db.js';

// More than anyone's phones, tablets and computers; the oldest go first.
export const MAX_SESSIONS = 50;

export const hashSessionToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const oldest = () => new Date(Date.now() - Number(config.get('sessionDays')) * 24 * 60 * 60 * 1000);

/** Start a session. Returns the raw token, which only the cookie may hold. */
export async function createSession(userId, db = knex) {
    const token = crypto.randomBytes(48).toString('hex');
    await db('sessions').insert({ token_hash: hashSessionToken(token), user_id: userId });
    await db('sessions').where({ user_id: userId }).whereNotIn(
        'token_hash',
        db('sessions').where({ user_id: userId }).where('created_at', '>', oldest())
            .orderBy('created_at', 'desc').limit(MAX_SESSIONS).select('token_hash'),
    ).del();
    return token;
}

/**
 * The user a session token belongs to, or null. `sessionHash` on the user
 * says which session this is.
 */
export async function userForSession(token) {
    if (!token) return null;
    const hash = hashSessionToken(token);
    const user = await knex('users').join('sessions', 'sessions.user_id', 'users.user_id')
        .where('sessions.token_hash', hash).where('sessions.created_at', '>', oldest())
        .first('users.*');
    return user ? { ...user, sessionHash: hash } : null;
}

/** Sign one browser out. */
export function endSession(token) {
    return knex('sessions').where({ token_hash: hashSessionToken(token) }).del();
}

/** Sign an account out everywhere, or everywhere but one session. */
export function endAllSessions(userId, { exceptHash = null } = {}, db = knex) {
    const q = db('sessions').where({ user_id: userId });
    if (exceptHash) q.whereNot({ token_hash: exceptHash });
    return q.del();
}
