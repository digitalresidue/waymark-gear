import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isHumanView, firstViewToday, resetSeen } from '../../server/kit-views.js';
import { memo, forget } from '../../server/memo.js';

const req = (ua, headers = {}, extra = {}) => ({
    method: 'GET',
    ip: '203.0.113.5',
    get: (h) => ({ 'user-agent': ua, ...headers })[h.toLowerCase()],
    ...extra,
});
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

describe('pack views', () => {
    test('people count; bots, previews, prefetches and scripts don\'t', () => {
        assert.equal(isHumanView(req(FIREFOX)), true);
        for (const ua of ['', 'Googlebot/2.1', 'facebookexternalhit/1.1', 'Slackbot-LinkExpanding 1.0', 'Discordbot/2.0', 'curl/8.5', 'python-requests/2.32', 'Mozilla/5.0 HeadlessChrome/131']) {
            assert.equal(isHumanView(req(ua)), false, ua);
        }
        assert.equal(isHumanView(req(FIREFOX, { 'sec-purpose': 'prefetch;prerender' })), false);
        assert.equal(isHumanView(req(FIREFOX, { purpose: 'prefetch' })), false);
        assert.equal(isHumanView(req(FIREFOX, {}, { method: 'HEAD' })), false);
    });

    test('once per visitor per pack per day', () => {
        resetSeen();
        const day = Date.UTC(2026, 11, 3, 12);
        assert.equal(firstViewToday(req(FIREFOX), 'abc', day), true);
        assert.equal(firstViewToday(req(FIREFOX), 'abc', day + 3600_000), false);
        assert.equal(firstViewToday(req(FIREFOX), 'xyz', day), true, 'another pack');
        assert.equal(firstViewToday(req(FIREFOX, {}, { ip: '198.51.100.9' }), 'abc', day), true, 'another visitor');
        assert.equal(firstViewToday(req(FIREFOX), 'abc', day + 24 * 3600_000), true, 'the next day');
    });
});

describe('memo', () => {
    test('one run per ttl, shared while running; failures not kept', async () => {
        forget();
        let runs = 0;
        const slow = () => new Promise((r) => setTimeout(() => r(++runs), 10));
        const [a, b] = await Promise.all([memo('k', 1000, slow), memo('k', 1000, slow)]);
        assert.equal(a, 1);
        assert.equal(b, 1);
        assert.equal(await memo('k', 1000, slow), 1);
        assert.equal(await memo('k', 1000, slow, Date.now() + 5000), 2, 'stale: worked out again');
        await assert.rejects(memo('bad', 1000, () => { throw new Error('db down'); }));
        assert.equal(await memo('bad', 1000, () => 'ok'), 'ok');
        forget('k');
        assert.equal(await memo('k', 1000, slow), 3);
    });
});
