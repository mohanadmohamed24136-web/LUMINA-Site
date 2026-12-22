const test = require('node:test');
const assert = require('node:assert');
const workspace = require('../backend/lib/designer-workspace');

const NOW = '2026-12-13T09:00:00.000Z';

function piece(overrides) {
    return Object.assign({
        order_item_id: 1,
        order_id: 10,
        order_code: 'LUM-1',
        product_name: 'T-Shirt',
        price: '1500.00',
        quantity: 1,
        production_stage: null,
        order_status: 'confirmed',
        order_created_at: '2026-12-12T09:00:00.000Z',
        lead_time_days: 14
    }, overrides);
}

test('a piece is new until it is cut, making while it is, delivered when it ships', () => {
    assert.equal(workspace.pieceState(piece({})), 'new');
    assert.equal(workspace.pieceState(piece({ production_stage: 'in_production' })), 'making');
    assert.equal(workspace.pieceState(piece({ production_stage: 'quality_check' })), 'making');
    assert.equal(workspace.pieceState(piece({ production_stage: 'delivery' })), 'delivered');
    assert.equal(workspace.pieceState(piece({ order_status: 'delivered' })), 'delivered');
    assert.equal(workspace.pieceState(piece({ order_status: 'cancelled' })), 'cancelled');
});

test('the workspace counts real pieces and keeps cancelled orders out of the money', () => {
    const summary = workspace.summarise({
        now: NOW,
        items: [
            piece({ order_item_id: 1 }),
            piece({ order_item_id: 2, production_stage: 'in_production', price: '1500.00', quantity: 2 }),
            piece({ order_item_id: 3, production_stage: 'delivery' }),
            piece({ order_item_id: 4, order_status: 'cancelled' })
        ]
    });
    assert.equal(summary.counts.new_orders, 1);
    assert.equal(summary.counts.making, 1);
    assert.equal(summary.counts.in_progress, 2);
    assert.equal(summary.counts.delivered, 1);
    // What those pieces sold for is reported as gross; what the designer is owed is the
    // flat fee on each piece, which does not depend on the workshop's cost, so it counts
    // even though none of these rows carries one. The panel still says how many pieces
    // are waiting on a cost, because LUMINA's margin on them is not known.
    assert.equal(summary.earnings.gross_live, 4500);
    assert.equal(summary.earnings.gross_delivered, 1500);
    assert.equal(summary.earnings.gross_total, 6000);
    assert.equal(summary.earnings.live, 450);   // 150 for one piece, 150 x 2 for the other
    assert.equal(summary.earnings.delivered, 150);
    assert.equal(summary.earnings.pieces_without_making_cost, 3);
});

test('a piece with a recorded making cost pays the same flat fee', () => {
    const summary = workspace.summarise({
        now: NOW,
        items: [
            piece({ order_item_id: 1, price: '1500.00', quantity: 1, making_cost: '296.55' })
        ]
    });
    // 1500 - 296.55 = 1203.45, and the fee is the flat 150 regardless.
    assert.equal(summary.earnings.live, 150);
    assert.equal(summary.earnings.gross_live, 1500);
    assert.equal(summary.earnings.pieces_without_making_cost, 0);
    assert.equal(summary.earnings.fee_per_piece, 150);
    assert.equal(summary.earnings.fee_is_launch_rate, true);
});

test('a deadline comes from the listing lead time, and a piece with none reports none', () => {
    const due = workspace.dueAt('2026-12-12T09:00:00.000Z', 14);
    assert.equal(due.toISOString(), '2026-12-26T09:00:00.000Z');
    assert.equal(workspace.dueAt('2026-12-12T09:00:00.000Z', null), null);
    assert.equal(workspace.dueAt('2026-12-12T09:00:00.000Z', 0), null);
});

test('a piece promised inside the week is due soon, and one promised yesterday is late', () => {
    const summary = workspace.summarise({
        now: NOW,
        items: [
            piece({ order_item_id: 1, order_created_at: '2026-12-08T09:00:00.000Z', lead_time_days: 7 }),
            piece({ order_item_id: 2, order_created_at: '2026-12-01T09:00:00.000Z', lead_time_days: 7 }),
            piece({ order_item_id: 3, order_created_at: '2026-12-12T09:00:00.000Z', lead_time_days: 30 })
        ]
    });
    assert.equal(summary.counts.due_soon, 1);
    assert.equal(summary.counts.overdue, 1);
    assert.equal(summary.deadlines[0].order_id, 10);
    assert.equal(summary.deadlines[0].late, true);
});

test('no capacity limit and no pause means the studio accepts work', () => {
    const summary = workspace.summarise({ now: NOW, items: [piece({})], capacity: { max_active_pieces: null, paused: 0 } });
    assert.equal(summary.capacity.remaining, null);
    assert.equal(summary.capacity.at_capacity, false);
    assert.equal(summary.capacity.accepting, true);
});

test('a studio at its limit stops accepting, and a paused studio stops either way', () => {
    const atLimit = workspace.summarise({
        now: NOW,
        items: [piece({ order_item_id: 1 }), piece({ order_item_id: 2, production_stage: 'in_production' })],
        capacity: { max_active_pieces: 2, paused: 0 }
    });
    assert.equal(atLimit.capacity.in_progress, 2);
    assert.equal(atLimit.capacity.at_capacity, true);
    assert.equal(atLimit.capacity.accepting, false);
    assert.equal(atLimit.capacity.remaining, 0);

    const paused = workspace.summarise({
        now: NOW,
        items: [piece({})],
        capacity: { max_active_pieces: 10, paused: 1 }
    });
    assert.equal(paused.capacity.paused, true);
    assert.equal(paused.capacity.accepting, false);
});

test('the refusal names the studio and says it is not the customer\'s fault', () => {
    const paused = workspace.capacityMessage('Rania Mohamed', { paused: 1, max_active_pieces: 5 });
    assert.match(paused, /Rania Mohamed/);
    assert.match(paused, /paused new orders/);
    const full = workspace.capacityMessage('Rania Mohamed', { paused: 0, max_active_pieces: 5 });
    assert.match(full, /at capacity/);
    assert.equal(workspace.capacityMessage(null, { paused: 0 }), 'This designer is at capacity and is not taking new orders right now. Try again in a few days, or choose another piece.');
});

const { pieceName } = require('../backend/lib/piece-name');

test('a piece name never carries the customer address that old rows put in it', () => {
    assert.equal(pieceName('T-shirt @ Khalf Mahata Al Sarf Al Sehi Street, Al Aqraa, Gharbia, 31641, Egypt'), 'T-shirt');
    assert.equal(pieceName('T-Shirt'), 'T-Shirt');
    assert.equal(pieceName('  Linen   Shirt  '), 'Linen Shirt');
    assert.equal(pieceName(null), '');
    assert.equal(pieceName(''), '');
});
