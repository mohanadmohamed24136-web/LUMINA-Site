const test = require('node:test');
const assert = require('node:assert');
const rules = require('../backend/lib/substitution');

const cotton = { id: 1, name: 'Cotton lycra single', price_amount: '142.70', price_unit: 'per_metre', quote_only: 0, availability: 'out' };
const interlock = { id: 2, name: 'Light interlock', price_amount: '151.40', price_unit: 'per_metre', quote_only: 0, availability: 'available' };
const quoted = { id: 9, name: 'Deltex jersey', price_amount: null, price_unit: 'per_metre', quote_only: 1, availability: 'available' };

test('the difference is arithmetic on the library prices and the metres on the order', () => {
    const impact = rules.priceImpact({ from: cotton, to: interlock, metres: 1.6 });
    assert.equal(impact.comparable, true);
    assert.equal(impact.from_total, 228.32);
    assert.equal(impact.to_total, 242.24);
    assert.equal(impact.delta, 13.92);
    assert.equal(impact.direction, 'more');
});

test('a quote-only fabric is never part of a price comparison', () => {
    const impact = rules.priceImpact({ from: cotton, to: quoted, metres: 1.6 });
    assert.equal(impact.comparable, false);
    assert.equal(impact.delta, null);
    assert.match(impact.reason, /quote only/);
    const other = rules.priceImpact({ from: quoted, to: interlock, metres: 1.6 });
    assert.equal(other.comparable, false);
    assert.match(other.reason, /no published price/);
});

test('two prices in different units are not subtracted', () => {
    const perKilo = Object.assign({}, interlock, { price_unit: 'per_kg' });
    const impact = rules.priceImpact({ from: cotton, to: perKilo, metres: 1.6 });
    assert.equal(impact.comparable, false);
    assert.match(impact.reason, /per kilogram/);
});

test('no metres on the order means no figure rather than a guess', () => {
    const impact = rules.priceImpact({ from: cotton, to: interlock, metres: null });
    assert.equal(impact.comparable, false);
    assert.match(impact.reason, /how many metres/);
});

test('a cancelled order and a piece already being cut are both refused', () => {
    assert.equal(rules.canPropose({ order: { status: 'cancelled' }, item: {}, from: cotton, to: interlock }).ok, false);
    assert.match(rules.canPropose({ order: { status: 'confirmed' }, item: { production_stage: 'in_production' }, from: cotton, to: interlock }).reason, /already in production/);
    assert.equal(rules.canPropose({ order: { status: 'confirmed' }, item: {}, from: cotton, to: interlock }).ok, true);
});

test('the same fabric, a missing fabric or an out-of-stock one cannot be proposed', () => {
    assert.match(rules.canPropose({ order: {}, item: {}, from: cotton, to: cotton }).reason, /already on the order/);
    assert.match(rules.canPropose({ order: {}, item: {}, from: cotton, to: null }).reason, /Choose the fabric/);
    assert.match(rules.canPropose({ order: {}, item: {}, from: cotton, to: Object.assign({}, interlock, { availability: 'out' }) }).reason, /out of stock/);
});

test('a proposal needs the fabric and a reason the customer can read', () => {
    const empty = rules.cleanProposal({});
    assert.equal(empty.errors.length, 2);
    const ok = rules.cleanProposal({ to_material_id: '2', reason: 'The cotton lycra is out until the end of the month.' });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.materialId, 2);
});
