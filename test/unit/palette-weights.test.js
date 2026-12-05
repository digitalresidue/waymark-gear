import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import weightUtils from '../../client/utils/weight.js';
import { withPalette, paletteMiddleware } from '../../server/palette.js';

describe('weights for reading', () => {
    test('one format per unit, so columns line up', () => {
        assert.equal(weightUtils.MgToFixedWeight(997903, 'lb'), '2.20');
        assert.equal(weightUtils.MgToFixedWeight(1011510, 'lb'), '2.23');
        assert.equal(weightUtils.MgToFixedWeight(538640, 'oz'), '19.0');
        assert.equal(weightUtils.MgToFixedWeight(79379, 'oz'), '2.8');
        assert.equal(weightUtils.MgToFixedWeight(123456, 'g'), '123');
        assert.equal(weightUtils.MgToFixedWeight(1500000, 'kg'), '1.50');
        assert.equal(weightUtils.MgToFixedWeight(0, 'lb'), '0.00');
        assert.equal(weightUtils.MgToFixedWeight(5, 'stone'), undefined);
    });
});

describe('palette preview', () => {
    test('adds data-palette to the html tag once', () => {
        assert.equal(withPalette('<!doctype html><html class="lp" lang="en"><body>', 'trail'), '<!doctype html><html data-palette="trail" class="lp" lang="en"><body>');
        assert.equal(withPalette('<html>', 'trail'), '<html data-palette="trail">');
        const once = withPalette('<html class="lp">', 'trail');
        assert.equal(withPalette(once, 'trail'), once);
        assert.equal(withPalette('<html class="lp">', null), '<html class="lp">');
    });

    const run = (query, cookie) => {
        const out = { cookies: [], cleared: [], headers: {}, sent: null };
        const req = { query, headers: { cookie } };
        const res = {
            cookie: (n, v) => out.cookies.push([n, v]),
            clearCookie: (n) => out.cleared.push(n),
            set: (k, v) => { out.headers[k] = v; },
            get: () => 'text/html',
            send: (b) => { out.sent = b; },
        };
        paletteMiddleware(req, res, () => {});
        res.send('<html class="lp"><body>');
        return out;
    };

    test('?palette=trail remembers it; ?palette=classic forgets; others ignored', () => {
        const on = run({ palette: 'trail' }, '');
        assert.deepEqual(on.cookies, [['wg_palette', 'trail']]);
        assert.match(on.sent, /data-palette="trail"/);
        assert.equal(on.headers['Cache-Control'], 'private, no-store');

        const kept = run({}, 'a=1; wg_palette=trail');
        assert.match(kept.sent, /data-palette="trail"/);

        const off = run({ palette: 'classic' }, 'wg_palette=trail');
        assert.deepEqual(off.cleared, ['wg_palette']);
        assert.doesNotMatch(off.sent, /data-palette/);

        const junk = run({ palette: 'neon' }, 'wg_palette=<script>');
        assert.deepEqual(junk.cookies, []);
        assert.doesNotMatch(junk.sent, /data-palette/);
    });
});
