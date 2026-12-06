import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import weightUtils from '../../client/utils/weight.js';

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
