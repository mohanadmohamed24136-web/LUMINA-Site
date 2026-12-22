// The commission split, and the arithmetic behind the owner's decision.
const test = require('node:test');
const assert = require('node:assert');
const commission = require('../backend/lib/commission');

test('the designer is paid a flat 150 EGP per piece, whatever the workshop costs', () => {
    // The order in front of him: sale 1,500, making cost 296.55.
    const line = commission.splitLine({ sale: 1500, making: 296.55, env: {} });
    assert.equal(line.designer_fee, 150);
    assert.equal(line.remainder, 1203.45);
    assert.equal(line.lumina_margin, 1053.45);  // the remainder less the royalty
    // The old shape, 20% of the remainder, paid 240.69 on this sale.
    assert.notEqual(line.designer_fee, 240.69);
});

test('the fee does not move when the making cost does', () => {
    const cheap = commission.splitLine({ sale: 1500, making: 296.55, env: {} });
    const dear = commission.splitLine({ sale: 1500, making: 501, env: {} });
    assert.equal(cheap.designer_fee, dear.designer_fee);
    assert.equal(dear.lumina_margin, 849);
});

test('the split always adds back up to the sale', () => {
    for (const [sale, making] of [[1500, 296.55], [1700, 0], [2250, 1300.4], [1150, 1149.99], [990, 120]]) {
        const line = commission.splitLine({ sale, making, env: {} });
        const parts = commission.round2(line.making + line.designer_fee + line.lumina_margin);
        assert.equal(parts, commission.round2(sale), sale + ' / ' + making);
    }
});

test('a piece with no recorded making cost still earns the fee, but has no margin', () => {
    const line = commission.splitLine({ sale: 1500, making: null, env: {} });
    assert.equal(line.known, false);
    assert.equal(line.basis, 'making-cost-not-recorded');
    assert.equal(line.designer_fee, 150);
    assert.equal(line.lumina_margin, null);
});

test('the fee is never more than the piece sold for', () => {
    const line = commission.splitLine({ sale: 90, making: 10, env: {} });
    assert.equal(line.designer_fee, 90);
    assert.equal(line.lumina_margin, -10);
});

test('a piece that costs as much as it sold for still pays the fee and shows the loss', () => {
    const line = commission.splitLine({ sale: 300, making: 300, env: {} });
    assert.equal(line.known, true);
    assert.equal(line.designer_fee, 150);
    assert.equal(line.lumina_margin, -150);
    const over = commission.splitLine({ sale: 300, making: 340, env: {} });
    assert.equal(over.designer_fee, 150);
    assert.equal(over.lumina_margin, -190);
});

test('the fee is one number, and 150 is labelled as the launch rate', () => {
    assert.equal(commission.configuredFee({}), 150);
    assert.equal(commission.feeIsLaunchRate({}), true);
    assert.equal(commission.configuredFee({ DESIGNER_FEE_EGP: '200' }), 200);
    assert.equal(commission.feeIsLaunchRate({ DESIGNER_FEE_EGP: '200' }), false);
    // A negative fee must not turn into the designer paying to work.
    assert.equal(commission.configuredFee({ DESIGNER_FEE_EGP: '-40' }), 150);
    assert.equal(commission.feeIsLaunchRate({ DESIGNER_FEE_EGP: '-40' }), true);
});

test('an order totals the fee on every piece and the margin only where cost is known', () => {
    const order = commission.splitOrder([
        { id: 1, price: 1500, quantity: 1, making_cost: 296.55, product_name: 'Dress' },
        { id: 2, price: 800, quantity: 2, making_cost: null, product_name: 'Shirt' }
    ], {});
    assert.equal(order.totals.sale, 1500);
    assert.equal(order.totals.making, 296.55);
    assert.equal(order.totals.designer_fee, 450);  // 150 for the dress, 150 per shirt
    assert.equal(order.totals.lumina_margin, 1053.45);
    assert.equal(order.totals.lines_without_making_cost, 1);
    assert.equal(order.totals.sale_without_making_cost, 1600);
});

test('a quantity multiplies the fee as well as the sale', () => {
    const order = commission.splitOrder([
        { id: 3, price: 500, quantity: 3, making_cost: 100 }
    ], {});
    assert.equal(order.lines[0].sale, 1500);
    assert.equal(order.lines[0].making, 300);
    assert.equal(order.lines[0].remainder, 1200);
    assert.equal(order.lines[0].designer_fee, 450);
    assert.equal(order.lines[0].lumina_margin, 750);
});
