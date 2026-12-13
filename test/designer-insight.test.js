const test = require('node:test');
const assert = require('node:assert');
const insight = require('../backend/lib/designer-insight');

test('a deadline is the order date plus the lead time the listing promised', () => {
    const promised = insight.promisedDate('2026-12-01T10:00:00Z', 14);
    assert.equal(insight.dayText(promised), '2026-12-15');
    assert.equal(insight.promisedDate('2026-12-01T10:00:00Z', 0), null);
    assert.equal(insight.promisedDate(null, 14), null);
});

test('days left counts whole days, and a late piece says so', () => {
    assert.equal(insight.daysLeft('2026-12-20T00:00:00Z', '2026-12-13T08:00:00Z'), 7);
    assert.equal(insight.daysLeft('2026-12-10T00:00:00Z', '2026-12-13T08:00:00Z'), -3);
    const late = insight.calendarEntry({ id: 1, order_created_at: '2026-11-01T00:00:00Z', lead_time_days: 14, production_stage: 'cutting' }, '2026-12-13T08:00:00Z');
    assert.equal(late.late, true);
    assert.equal(late.delivered, false);
    const done = insight.calendarEntry({ id: 2, order_created_at: '2026-11-01T00:00:00Z', lead_time_days: 14, production_stage: 'delivery' }, '2026-12-13T08:00:00Z');
    assert.equal(done.late, false);
});

test('a rate stays hidden until there are enough records behind it', () => {
    const thin = insight.rate(1, 2, 'x');
    assert.equal(thin.value, null);
    assert.equal(thin.enough, false);
    assert.match(thin.note, /2 of 5/);
    const empty = insight.rate(0, 0, 'x');
    assert.equal(empty.value, null);
    assert.match(empty.note, /Nothing recorded/);
    const real = insight.rate(4, 5, 'x');
    assert.equal(real.value, 80);
    assert.equal(real.enough, true);
});

test('an average rating is withheld below the sample floor', () => {
    assert.equal(insight.average([5, 4]).value, null);
    assert.equal(insight.average([5, 4]).count, 2);
    assert.equal(insight.average([5, 4, 5, 4, 5]).value, 4.6);
    assert.equal(insight.average([]).value, null);
});
