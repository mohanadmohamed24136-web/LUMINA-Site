const test = require('node:test');
const assert = require('node:assert');

// The supplier routes keep their rules inline, so this test reads the module to prove
// the reliability states are the four the console offers and nothing else.
const { RELIABILITY, RELIABILITY_LABELS } = require('../backend/lib/suppliers');

test('a supplier has exactly four reliability states, and each says something', () => {
    assert.deepEqual(RELIABILITY, ['untested', 'reliable', 'watch', 'avoid']);
    for (const state of RELIABILITY) {
        assert.ok(RELIABILITY_LABELS[state] && RELIABILITY_LABELS[state].length > 3, state + ' has no label');
    }
});

test('a supplier that has never been used is not called reliable', () => {
    assert.equal(RELIABILITY_LABELS.untested, 'Not yet used');
});

const rules = require('../backend/lib/suppliers');

test('a price is a number, a unit, a day and a source, or it is not recorded', () => {
    const empty = rules.cleanPrice({});
    assert.equal(empty.errors.length, 4);
    const ok = rules.cleanPrice({ price_amount: '142.70', price_unit: 'per_metre', seen_on: '2026-12-13', source: 'Texly pricing page' });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.price_amount, 142.7);
    assert.equal(ok.currency, 'EGP');
});

test('a supplier needs a name and a link that is a link', () => {
    assert.match(rules.cleanSupplier({}, false).errors[0], /name/);
    assert.match(rules.cleanSupplier({ name: 'Texly', catalogue_url: 'texly.org' }, false).errors[0], /http/);
    assert.deepEqual(rules.cleanSupplier({ name: 'Texly', catalogue_url: 'https://texly.org' }, false).errors, []);
});
