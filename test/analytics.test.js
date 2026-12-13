const test = require('node:test');
const assert = require('node:assert');
const rules = require('../backend/lib/analytics');

test('a rate over too few records is not shown as a result', () => {
    const thin = rules.rate(1, 2);
    assert.equal(thin.value, 50);
    assert.equal(thin.enough, false);
    assert.match(thin.note, /too few/);
    const empty = rules.rate(0, 0);
    assert.equal(empty.value, null);
    assert.match(empty.note, /Nothing recorded/);
    const solid = rules.rate(8, 10);
    assert.equal(solid.enough, true);
    assert.equal(solid.note, null);
});

test('a piece with no lead time is unknown, not late', () => {
    const result = rules.onTime([
        { stage_updated_at: '2026-12-10T00:00:00Z', order_created_at: '2026-12-01T00:00:00Z', lead_time_days: 14 },
        { stage_updated_at: '2026-12-20T00:00:00Z', order_created_at: '2026-12-01T00:00:00Z', lead_time_days: 14 },
        { stage_updated_at: '2026-12-20T00:00:00Z', order_created_at: '2026-12-01T00:00:00Z', lead_time_days: null }
    ]);
    assert.equal(result.numerator, 1);
    assert.equal(result.denominator, 2);
    assert.equal(result.late, 1);
    assert.equal(result.unknown, 1);
    assert.match(result.note, /not counted either way/);
});

test('a margin is only read when enough estimates carry cost lines', () => {
    const thin = rules.marginAgainstEstimate([{ total: 1500, cost_total: 1000 }]);
    assert.equal(thin.margin, 500);
    assert.equal(thin.enough, false);
    assert.match(thin.note, /too few/);
    const none = rules.marginAgainstEstimate([{ total: 1500, cost_total: null }]);
    assert.equal(none.margin, null);
    assert.equal(none.skipped, 1);
});

test('cancellation reasons come from the rows, and a missing reason is named as missing', () => {
    const summary = rules.cancellationSummary(
        [{ status: 'cancelled' }, { status: 'confirmed' }],
        [{ reason: 'Changed their mind' }, { reason: '' }]
    );
    assert.equal(summary.numerator, 1);
    assert.equal(summary.denominator, 2);
    assert.equal(summary.reasons.length, 2);
    assert.ok(summary.reasons.some((row) => row.reason === 'no reason recorded'));
});

test('an average needs a sample too', () => {
    const one = rules.average([5]);
    assert.equal(one.value, 5);
    assert.equal(one.enough, false);
    assert.equal(rules.average([]).value, null);
});

test('the left-out note accounts for every excluded row', () => {
    assert.match(rules.excludedNote(17, 15), /^32 order\(s\)/);
    assert.match(rules.excludedNote(17, 15), /17 from the simulated checkout and 15 marked as our own verification runs/);
    assert.match(rules.excludedNote(0, 15), /^15 order\(s\)/);
    assert.equal(/undefined|NaN/.test(rules.excludedNote(0, 0)), false);
    assert.match(rules.excludedNote(0, 0), /every figure above is from real orders/);
});
