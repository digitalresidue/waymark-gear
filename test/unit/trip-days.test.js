import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { tripDay, dayOneOf, newEntryDate } from '../../client/utils/trip-days.js';

describe('trip journal days', () => {
    test('days count from day one, so gaps between posts show', () => {
        assert.deepEqual(['2027-04-01', '2027-04-04', '2027-04-09', '2027-08-18'].map((d) => tripDay(d, '2027-04-01')), [1, 4, 9, 140]);
        assert.equal(tripDay('2027-03-31', '2027-04-01'), null, 'before the start');
        assert.equal(tripDay(null, '2027-04-01'), null);
        assert.equal(tripDay('2027-04-03', null), null);
        // Across a daylight-saving change, still whole days.
        assert.equal(tripDay('2027-03-20', '2027-03-10'), 11);
    });

    test('day one is the start date, else the first dated entry', () => {
        assert.equal(dayOneOf('2027-04-01', ['2027-03-30']), '2027-04-01');
        assert.equal(dayOneOf(null, ['2027-04-09', null, '2027-04-02']), '2027-04-02');
        assert.equal(dayOneOf(null, []), null);
    });

    test('a new entry is dated today on the trail, the next day when written up later', () => {
        // Under way: today, however long since the last post.
        assert.equal(newEntryDate({ today: '2027-04-09', startDate: '2027-04-01', lastDate: '2027-04-02' }), '2027-04-09');
        assert.equal(newEntryDate({ today: '2027-04-09', startDate: '2027-04-01', endDate: '2027-08-18', lastDate: '2027-04-02' }), '2027-04-09');
        // Written up after the trip: the day after the last entry, kept within the trip.
        assert.equal(newEntryDate({ today: '2027-12-01', startDate: '2027-04-01', endDate: '2027-04-05', lastDate: '2027-04-02' }), '2027-04-03');
        assert.equal(newEntryDate({ today: '2027-12-01', startDate: '2027-04-01', endDate: '2027-04-05', lastDate: '2027-04-05' }), '2027-04-05');
        // Planned ahead (starts later): from the start date.
        assert.equal(newEntryDate({ today: '2027-01-10', startDate: '2027-04-01' }), '2027-04-01');
        // No start date: the day after the last entry, or today.
        assert.equal(newEntryDate({ today: '2027-04-09', lastDate: '2027-04-02' }), '2027-04-03');
        assert.equal(newEntryDate({ today: '2027-04-09' }), '2027-04-09');
    });
});
