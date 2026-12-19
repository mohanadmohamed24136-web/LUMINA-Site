// The commission split, and the arithmetic the owner is being asked to approve.
const test = require('node:test');
const assert = require('node:assert');
const commission = require('../backend/lib/commission');

test('the designer is paid from what is left after the workshop, not from the sale', () => {
    // The order in front of him: sale 1,500, making cost 296.55.
    const line = commission.splitLine({ sale: 1500, making: 296.55, env: {} });
    assert.equal(line.remainder, 1203.45);
    assert.equal(line.designer_fee, 240.69);   // 20% of 1,203.45
    assert.equal(line.lumina_margin, 962.76);  // the rest of the remainder
    // The fee must not be 20% of the sale, which would be 300.
    assert.notEqual(line.designer_fee, 300);
});

test('the split always adds back up to the sale', () => {
    for (const [sale, making] of [[1500, 296.55], [1700, 0], [2250, 1300.4], [1150, 1149.99], [990, 120]]) {
        const line = commission.splitLine({ sale, making, env: {} });
        const parts = commission.round2(line.making + line.designer_fee + line.lumina_margin);
        assert.equal(parts, commission.round2(sale), sale + ' / ' + making);
    }
});

test('a piece whose workshop cost is not recorded has no split rather than a guess', () => {
    const line = commission.splitLine({ sale: 1500, making: null, env: {} });
    assert.equal(line.known, false);
    assert.equal(line.basis, 'making-cost-not-recorded');
    assert.equal(line.designer_fee, null);
    assert.equal(line.lumina_margin, null);
});

test('a piece that costs as much as it sold for pays the designer nothing and shows the loss', () => {
    const line = commission.splitLine({ sale: 300, making: 300, env: {} });
    assert.equal(line.known, true);
    assert.equal(line.designer_fee, 0);
    assert.equal(line.lumina_margin, 0);
    const over = commission.splitLine({ sale: 300, making: 340, env: {} });
    assert.equal(over.designer_fee, 0);
    assert.equal(over.lumina_margin, -40);
});

test('the rate is one number, and 20% is labelled as a default', () => {
    assert.equal(commission.configuredRate({}), 0.2);
    assert.equal(commission.rateIsDefault({}), true);
    assert.equal(commission.configuredRate({ DESIGNER_FEE_RATE: '0.15' }), 0.15);
    assert.equal(commission.rateIsDefault({ DESIGNER_FEE_RATE: '0.15' }), false);
    // A typo must not turn into a 200% payout.
    assert.equal(commission.configuredRate({ DESIGNER_FEE_RATE: '2' }), 0.2);
    assert.equal(commission.rateIsDefault({ DESIGNER_FEE_RATE: '2' }), true);
});

test('an order totals only the pieces whose making cost is recorded, and counts the rest', () => {
    const order = commission.splitOrder([
        { id: 1, price: 1500, quantity: 1, making_cost: 296.55, product_name: 'Dress' },
        { id: 2, price: 800, quantity: 2, making_cost: null, product_name: 'Shirt' }
    ], {});
    assert.equal(order.totals.sale, 1500);
    assert.equal(order.totals.making, 296.55);
    assert.equal(order.totals.designer_fee, 240.69);
    assert.equal(order.totals.lumina_margin, 962.76);
    assert.equal(order.totals.lines_without_making_cost, 1);
    assert.equal(order.totals.sale_without_making_cost, 1600);
});

test('a quantity multiplies both the sale and the making cost', () => {
    const order = commission.splitOrder([
        { id: 3, price: 500, quantity: 3, making_cost: 100 }
    ], {});
    assert.equal(order.lines[0].sale, 1500);
    assert.equal(order.lines[0].making, 300);
    assert.equal(order.lines[0].remainder, 1200);
    assert.equal(order.lines[0].designer_fee, 240);
});
