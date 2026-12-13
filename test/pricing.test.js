const test = require('node:test');
const assert = require('node:assert');
const pricing = require('../backend/lib/pricing');

const cottonLycra = { id: 1, name: 'Cotton lycra single', price_amount: 142.7, price_unit: 'per_metre', quote_only: 0 };

test('a single made-to-measure tee prices from the fabric, the tier and the margin', () => {
    const estimate = pricing.computeEstimate({
        material: cottonLycra, metres: 1.6, printing: 'none', quantity: 1, designFee: 0, delivery: 50
    });
    assert.equal(estimate.state, 'estimated');
    // 1.6 m at 142.70 = 228.32 fabric; sewing midpoint 62.50; no printing.
    assert.equal(estimate.cost.fabric.total, 228.32);
    assert.equal(estimate.cost.sewing.total, 62.5);
    assert.equal(estimate.cost.printing.total, 0);
    // Margin is 20% of design + fabric + making, never of delivery.
    assert.equal(estimate.cost.margin_base, 290.82);
    assert.equal(estimate.cost.margin, 58.16);
    // Customer total is the cost plus the margin plus delivery, to the piastre.
    assert.equal(estimate.customer.total, 398.98);
});

test('the customer lines add up to the customer total exactly', () => {
    const estimate = pricing.computeEstimate({
        material: cottonLycra, metres: 1.6, printing: 'screen', quantity: 1, designFee: 100, delivery: 50
    });
    const sum = estimate.customer.lines.reduce((total, line) => total + line.amount, 0);
    assert.equal(Math.round(sum * 100) / 100, estimate.customer.total);
    assert.deepEqual(estimate.customer.lines.map((l) => l.key), ['design', 'materials', 'making', 'delivery']);
    // Delivery is passed through at cost: it takes none of the margin.
    const delivery = estimate.customer.lines.filter((l) => l.key === 'delivery')[0];
    assert.equal(delivery.amount, 50);
});

test('the customer view carries no supplier, no cost and no margin', () => {
    const estimate = pricing.computeEstimate({
        material: cottonLycra, metres: 1.6, printing: 'dtf', quantity: 2, designFee: 0, delivery: 50
    });
    const view = pricing.customerView(estimate);
    const text = JSON.stringify(view);
    assert.equal(view.state, 'estimated');
    assert.ok(!/margin/i.test(text));
    assert.ok(!/Texly/.test(text));
    assert.ok(!/142\.7/.test(text), 'the fabric unit price must not leak into the customer view');
    assert.deepEqual(Object.keys(view.lines[0]).sort(), ['amount', 'key', 'label_ar', 'label_en']);
});

test('a quote-only material is priced on request, never with a borrowed number', () => {
    const estimate = pricing.computeEstimate({
        material: { id: 9, name: 'Woven poplin', quote_only: 1, price_amount: null, price_unit: 'per_metre' },
        metres: 2, printing: 'none', quantity: 1, delivery: 50
    });
    assert.equal(estimate.state, 'price_on_request');
    assert.match(estimate.reason, /quote only/i);
    const view = pricing.customerView(estimate);
    assert.equal(view.state, 'price_on_request');
    assert.equal(view.total, undefined);
});

test('missing metres are priced on request rather than assumed', () => {
    const estimate = pricing.computeEstimate({ material: cottonLycra, metres: '', printing: 'none', quantity: 1, delivery: 50 });
    assert.equal(estimate.state, 'price_on_request');
    assert.match(estimate.reason, /metres/i);
});

test('a material priced per kilo is not treated as metres of fabric', () => {
    const estimate = pricing.computeEstimate({
        material: { id: 3, name: 'Yarn dyed jersey', price_amount: 300, price_unit: 'per_kg', quote_only: 0 },
        metres: 2, printing: 'none', quantity: 1, delivery: 50
    });
    assert.equal(estimate.state, 'price_on_request');
    assert.match(estimate.reason, /per kg/i);
});

test('sewing follows the quantity tier the research quoted', () => {
    assert.equal(pricing.sewingEstimate(1).amount, 62.5);
    assert.equal(pricing.sewingEstimate(100).amount, 45);
    assert.equal(pricing.sewingEstimate(500).amount, 35);
    assert.equal(pricing.sewingEstimate(1).label, 'single piece');
});

test('printing follows the researched ranges, and none costs nothing', () => {
    assert.equal(pricing.printingEstimate('screen').amount, 8.5);
    assert.equal(pricing.printingEstimate('dtf').amount, 20);
    assert.equal(pricing.printingEstimate('none').amount, 0);
    assert.equal(pricing.printingEstimate('foil'), null);
});

test('every assumption the number rests on is recorded with it', () => {
    const estimate = pricing.computeEstimate({
        material: cottonLycra, metres: 1.6, printing: 'screen', quantity: 1, designFee: 0, delivery: 50
    });
    assert.ok(estimate.assumptions.length >= 4);
    assert.ok(estimate.assumptions.some((line) => /midpoint/i.test(line)));
    assert.ok(estimate.assumptions.some((line) => /20%/.test(line)));
    assert.equal(estimate.cost.margin_rate, 0.2);
});

test('a bigger quantity multiplies fabric, sewing and printing but not delivery', () => {
    const one = pricing.computeEstimate({ material: cottonLycra, metres: 1.6, printing: 'none', quantity: 1, delivery: 50 });
    const ten = pricing.computeEstimate({ material: cottonLycra, metres: 1.6, printing: 'none', quantity: 10, delivery: 50 });
    assert.equal(ten.cost.fabric.total, Math.round(one.cost.fabric.total * 10 * 100) / 100);
    assert.equal(ten.cost.delivery, one.cost.delivery);
    assert.ok(ten.cost.sewing.total > one.cost.sewing.total);
});
