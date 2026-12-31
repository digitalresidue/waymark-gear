// Talking to Stripe: settings, one call, and ending someone's subscription.
// Kept apart from billing.js (the routes) so account deletion, including the
// operator's script, can use it without loading the web server.

import config from 'config';

export const stripe = () => (config.has('stripe') ? config.get('stripe') : {});

// Stripe takes form-encoded bodies with bracketed keys.
function form(obj, prefix = '', out = new URLSearchParams()) {
    for (const [k, v] of Object.entries(obj)) {
        if (v === undefined || v === null) continue;
        const key = prefix ? `${prefix}[${k}]` : k;
        if (typeof v === 'object') form(v, key, out);
        else out.append(key, String(v));
    }
    return out;
}

export async function stripeCall(method, path, body) {
    const s = stripe();
    const res = await fetch(`${s.apiBase || 'https://api.stripe.com'}${path}`, {
        method,
        headers: { Authorization: `Bearer ${s.secretKey}`, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
        body: body ? form(body).toString() : undefined,
        signal: AbortSignal.timeout(20_000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error((json.error && json.error.message) || `Stripe error ${res.status}`);
        err.stripeCode = (json.error && json.error.code) || '';
        throw err;
    }
    return json;
}

/** End one subscription now: no more charges, no refund. */
export async function cancelSubscription(id) {
    try {
        await stripeCall('DELETE', `/v1/subscriptions/${encodeURIComponent(id)}`);
    } catch (err) {
        if (err.stripeCode !== 'resource_missing') throw err; // already ended
    }
}

/**
 * End every subscription an account has. Returns how many. Throws if Stripe
 * can't be asked or refuses: the caller must not go on to delete the account,
 * or its owner would keep paying with no way to sign in and stop it.
 */
export async function cancelSubscriptionsFor(user) {
    if (!user.stripe_customer_id) return 0;
    if (!stripe().secretKey) {
        // Payments were turned off here. Only a plan Stripe still pays for matters.
        const paying = user.plan === 'supporter' && user.plan_source === 'stripe'
            && (!user.plan_until || new Date(user.plan_until).getTime() > Date.now());
        if (!paying) return 0;
        throw new Error('This account pays through Stripe, but STRIPE_SECRET_KEY is not set.');
    }
    let subs;
    try {
        // Leaves out the ones already cancelled.
        subs = (await stripeCall('GET', `/v1/subscriptions?customer=${encodeURIComponent(user.stripe_customer_id)}&limit=100`)).data || [];
    } catch (err) {
        if (err.stripeCode === 'resource_missing') return 0; // no such customer any more
        throw err;
    }
    const live = subs.filter((s) => !['canceled', 'incomplete_expired'].includes(s.status));
    for (const sub of live) await cancelSubscription(sub.id);
    return live.length;
}
