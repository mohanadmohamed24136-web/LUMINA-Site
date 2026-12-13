const test = require('node:test');
const assert = require('node:assert');
const exec = require('../backend/lib/executive');

test('booked and collected are shown apart, with the gap named', () => {
    const money = exec.moneyLines({ booked: 10000, collected: 4000, orderCount: 6, cancelledValue: 500, ledgerRows: 2, manualCount: 1, depositCount: 1, depositValue: 750 });
    assert.equal(money.booked.value, 10000);
    assert.equal(money.collected.value, 4000);
    assert.equal(money.gap.value, 6000);
    assert.match(money.gap.note, /no payment recorded/);
    assert.equal(money.deposits.value, 750);
    assert.equal(money.cancelled.value, 500);
});

test('nothing sold reads as nothing exists, not as a rate of zero', () => {
    const money = exec.moneyLines({ booked: 0, collected: 0, orderCount: 0 });
    assert.match(money.booked.note, /nothing exists/);
    assert.equal(money.average_order.value, null);
    assert.match(money.average_order.note, /No order to average/);
});

test('an average over a handful of orders says so instead of reading like a result', () => {
    const money = exec.moneyLines({ booked: 3000, collected: 3000, orderCount: 3 });
    assert.equal(money.average_order.value, 1000);
    assert.equal(money.average_order.enough, false);
    assert.match(money.average_order.note, /Only 3 order/);
});

test('modifications count the cases, the open ones and the cost only where a number exists', () => {
    const result = exec.modificationLines({
        cases: [
            { kind: 'repair', status: 'resolved', cost_egp: 150 },
            { kind: 'defect', status: 'open', cost_egp: null },
            { kind: 'repair', status: 'resolved', cost_egp: 50 }
        ],
        substitutions: [{ price_delta: 120 }, { price_delta: null }],
        circular: [{ status: 'completed' }, { status: 'in_work' }]
    });
    assert.equal(result.fit_cases.total, 3);
    assert.equal(result.fit_cases.by_kind.repair, 2);
    assert.equal(result.fit_cases.open, 1);
    assert.equal(result.fit_cases.cost_recorded, 200);
    assert.equal(result.fit_cases.cost_missing, 1);
    assert.equal(result.substitutions.price_delta, 120);
    assert.equal(result.substitutions.unknown_delta, 1);
    assert.equal(result.circular.by_state.in_work, 1);
    assert.equal(result.total_events, 7);
});

test('with nothing recorded, modifications say so in words', () => {
    const result = exec.modificationLines({});
    assert.equal(result.total_events, 0);
    assert.match(result.fit_cases.note, /No defect, repair or alteration/);
    assert.match(result.substitutions.note, /No fabric change/);
});

test('the figures that cannot be computed are named with the reason', () => {
    const list = exec.cannotCompute({ customers: 3, orders: 4 });
    const labels = list.map((item) => item.label);
    assert.ok(labels.includes('Customer acquisition cost'));
    assert.ok(labels.includes('Retention and repeat rate'));
    assert.ok(labels.includes('Lifetime value'));
    const retention = list.find((item) => item.label === 'Retention and repeat rate');
    assert.match(retention.why, /3 customer\(s\) and 4 order\(s\)/);
});

test('a ledger row that names its order is counted; one that does not is shown apart', () => {
    const tied = exec.moneyLines({ booked: 5000, collected: 5000, orderCount: 5, ledgerRows: 0, ledgerValue: 0, ledgerTiedRows: 2, ledgerTiedValue: 5000 });
    assert.equal(tied.ledger.tied_value, 5000);
    assert.equal(tied.ledger.rows, 0);
    assert.match(tied.ledger.note, /Every order payment in the ledger names its order/);
    const untied = exec.moneyLines({ booked: 0, collected: 0, orderCount: 0, ledgerRows: 7, ledgerValue: 14650 });
    assert.equal(untied.ledger.rows, 7);
    assert.equal(untied.ledger.value, 14650);
    assert.match(untied.ledger.note, /before the ledger carried an order id/);
});

test('a store whose orders are all cancelled is not described as never having had one', () => {
    const money = exec.moneyLines({ booked: 0, collected: 0, orderCount: 0, allOrderCount: 37 });
    assert.match(money.booked.note, /37 orders on record are cancelled or test/);
    assert.equal(/No order has been placed yet/.test(money.booked.note), false);
    assert.match(money.gap.note, /every order on record is cancelled or a test order/);
});

test('with no order rows at all the wording stays the empty-store one', () => {
    const money = exec.moneyLines({ booked: 0, collected: 0, orderCount: 0, allOrderCount: 0 });
    assert.match(money.booked.note, /nothing exists/);
    assert.match(money.gap.note, /No order exists/);
});
