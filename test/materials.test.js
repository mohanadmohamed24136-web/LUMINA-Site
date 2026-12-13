const test = require('node:test');
const assert = require('node:assert');
const materials = require('../backend/lib/materials');

test('a priced material needs a number, a unit and the day the price was seen', () => {
    const checked = materials.validateMaterial({
        name: 'Cotton lycra single',
        category: 'knit',
        price_amount: 142.7,
        price_unit: 'per_metre',
        price_seen_on: '2026-12-13'
    });
    assert.equal(checked.ok, true, checked.errors.join('; '));
    assert.equal(checked.values.price_amount, 142.7);
    assert.equal(checked.values.price_unit, 'per_metre');
});

test('a price with no date is refused, because a price without a date is a rumour', () => {
    const checked = materials.validateMaterial({
        name: 'Cotton pika', category: 'knit', price_amount: 215, price_unit: 'per_metre'
    });
    assert.equal(checked.ok, false);
    assert.ok(checked.errors.some((e) => /date/i.test(e)));
});

test('a material with no price at all is refused unless it is marked quote only', () => {
    const missing = materials.validateMaterial({ name: 'French terry', category: 'knit' });
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((e) => /quote-only/i.test(e)));

    const quoteOnly = materials.validateMaterial({ name: 'French terry', category: 'knit', quote_only: true });
    assert.equal(quoteOnly.ok, true, quoteOnly.errors.join('; '));
    assert.equal(quoteOnly.values.price_amount, null);
    assert.equal(quoteOnly.values.quote_only, 1);
});

test('a quote-only material never keeps a number even if one was sent', () => {
    const checked = materials.validateMaterial({
        name: 'Woven poplin', category: 'woven', quote_only: true, price_amount: 90, price_unit: 'per_metre', price_seen_on: '2026-12-13'
    });
    assert.equal(checked.ok, true);
    assert.equal(checked.values.price_amount, null);
    assert.equal(checked.values.price_seen_on, null);
});

test('the price reads as money with its unit, and quote-only reads as words', () => {
    assert.equal(materials.priceLabel({ price_amount: 142.7, price_unit: 'per_metre', price_currency: 'EGP' }), 'EGP 142.70 per metre');
    assert.equal(materials.priceLabel({ price_amount: 90, price_unit: 'per_kg', price_currency: 'EGP' }), 'EGP 90.00 per kg');
    assert.equal(materials.priceLabel({ quote_only: 1, price_amount: 90 }), 'Quote only');
});

test('a material is offered only for the garments it suits', () => {
    const row = { suitable_garments: ['tshirt', 'dress'] };
    assert.equal(materials.suitsGarment(row, 'tshirt'), true);
    assert.equal(materials.suitsGarment(row, 'trousers'), false);
    assert.equal(materials.suitsGarment({ suitable_garments: [] }, 'tshirt'), false);
});

test('suitability is cleaned to the garments the site knows', () => {
    assert.deepEqual(materials.normaliseGarments('tshirt, Trousers ,nonsense, tshirt'), ['tshirt', 'trousers']);
    assert.deepEqual(materials.normaliseGarments(['dress']), ['dress']);
});

test('availability is a state of its own and rejects anything else', () => {
    for (const state of materials.AVAILABILITY) {
        const checked = materials.validateMaterial({
            name: 'Cotton pika', category: 'knit', quote_only: true, availability: state
        });
        assert.equal(checked.ok, true, state + ': ' + checked.errors.join('; '));
        assert.equal(checked.values.availability, state);
    }
    const bad = materials.validateMaterial({ name: 'Cotton pika', category: 'knit', quote_only: true, availability: 'plenty' });
    assert.equal(bad.ok, false);
    assert.equal(materials.availabilityLabel('sourcing'), 'Sourcing');
});

test('the seed carries the researched prices and admits what it does not know', () => {
    const rows = materials.seedRows();
    assert.equal(rows.length, 5);
    const lycra = rows.filter((r) => r.name === 'Cotton lycra single')[0];
    assert.equal(lycra.price_amount, 142.7);
    assert.equal(lycra.price_unit, 'per_metre');
    assert.equal(lycra.supplier, 'Texly');
    assert.equal(lycra.price_seen_on, materials.SEED_SEEN_ON);
    assert.equal(lycra.minimum_order, '25 kg roll');
    // Composition and weight were not in the source, so they stay empty rather than
    // being filled with a plausible number.
    assert.equal(lycra.composition, null);
    assert.equal(lycra.gsm, null);
});
