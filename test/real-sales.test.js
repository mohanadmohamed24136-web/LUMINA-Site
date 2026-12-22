// One rule for what counts as a real sale, and the test flag winning where they disagree.
const test = require('node:test');
const assert = require('node:assert');
const realSales = require('../backend/lib/real-sales');
const workspace = require('../backend/lib/designer-workspace');

const NOW = '2026-12-13T09:00:00.000Z';

test('a plain order is a sale, and a test or simulated one is not', () => {
    assert.equal(realSales.isRealOrder({ is_test_order: 0, payment_simulated: 0, payment_method: 'card' }), true);
    assert.equal(realSales.isRealOrder({ is_test_order: null, payment_simulated: null, payment_method: null }), true);
    assert.equal(realSales.isRealOrder({ is_test_order: 1 }), false);
    assert.equal(realSales.isRealOrder({ payment_simulated: 1 }), false);
});

test('test wins where the flags disagree, in both directions', () => {
    // Flagged test, nothing else looks simulated: still not a sale.
    assert.equal(realSales.isRealOrder({ is_test_order: 1, payment_simulated: 0 }), false);
    // A simulated payment method with no flag: still not a sale.
    assert.equal(realSales.isRealOrder({ is_test_order: 0, payment_method: 'simulated' }), false);
    assert.equal(realSales.isRealOrder({ payment_method: 'Simulated checkout' }), false);
});

test('the SQL form says the same thing, with and without an alias', () => {
    assert.match(realSales.realOrderSql('o'), /o\.is_test_order/);
    assert.match(realSales.realOrderSql('o'), /simulated/);
    assert.doesNotMatch(realSales.realOrderSql(), /\.is_test_order/);
});

test('the Cairo day is a UTC window that follows the daylight rule', () => {
    const summer = realSales.cairoDayRange("2026-07-01");
    const winter = realSales.cairoDayRange("2026-12-20");
    // Egypt is UTC+3 under the summer daylight rule and UTC+2 in winter.
    assert.equal(summer.start.toISOString(), "2026-06-30T21:00:00.000Z");
    assert.equal(winter.start.toISOString(), "2026-12-19T22:00:00.000Z");
    assert.equal(winter.end.getTime() - winter.start.getTime(), 24 * 3600000);
});

test('a designer workspace leaves test and simulated orders out of the money', () => {
    const base = {
        order_item_id: 1, order_id: 10, order_code: 'LUM-1', product_name: 'T-Shirt',
        price: '1500.00', quantity: 1, production_stage: null, order_status: 'confirmed',
        order_created_at: '2026-12-12T09:00:00.000Z', lead_time_days: 14
    };
    const summary = workspace.summarise({
        now: NOW,
        items: [
            Object.assign({}, base, { order_item_id: 1, is_test_order: 0, payment_simulated: 0 }),
            Object.assign({}, base, { order_item_id: 2, is_test_order: 1 }),
            Object.assign({}, base, { order_item_id: 3, payment_simulated: 1 }),
            Object.assign({}, base, { order_item_id: 4, payment_method: 'simulated' })
        ]
    });
    assert.equal(summary.counts.new_orders, 1);
    assert.equal(summary.earnings.gross_live, 1500);
    assert.equal(summary.earnings.live, 150);
});
