import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { carriedGroup } from '../../server/trail-carried.js';

const group = (category, name = 'Thing', description = '') => carriedGroup({ category, name, description });

describe('most carried on a trail', () => {
    test("the catalog's own categories count, not only the broad names", () => {
        for (const c of ['Tent', 'Tarp', 'Hammock', 'Bivy', 'Shelter']) assert.equal(group(c), 'shelter', c);
        for (const c of ['Top Quilt', 'Sleeping Bag', 'Sleeping Pad', 'Underquilt', 'Sleep']) assert.equal(group(c), 'sleep', c);
        for (const c of ['Pack', 'Packs']) assert.equal(group(c), 'packs', c);
        for (const c of ['Mid Layer', 'Outer Layer']) assert.equal(group(c), 'insulation', c);
        for (const c of ['Shell', 'Rain Jacket']) assert.equal(group(c), 'shell', c);
    });
    test('loose clothing goes by the item', () => {
        assert.equal(group('Clothing', 'Nano Puff Hoody'), 'insulation');
        assert.equal(group('Clothing', 'Helium rain jacket'), 'shell');
        assert.equal(group('Clothing', 'Sun shirt'), null);
    });
    test('stakes, straps and pillows never top a trail', () => {
        for (const c of ['Stakes', 'Suspension', 'Ridgeline', 'Bug Net', 'Pillow', 'Stove', 'Accessories', 'Footwear', '']) assert.equal(group(c), null, c);
    });
});
