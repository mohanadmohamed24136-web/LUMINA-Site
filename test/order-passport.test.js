const test = require('node:test');
const assert = require('node:assert');
const passport = require('../backend/lib/order-passport');

test('an agreement keeps the specification and sheet versions the order was placed against', () => {
    const row = passport.buildAgreement({
        orderId: 7,
        orderItemId: 21,
        item: { id: 150001, name: 'Custom Tee', designerEmail: 'studio@example.com', product_type: 'made_to_measure', price: 1500, quantity: 1 },
        spec: { spec_id: 4, version: 3 },
        sheet: { id: 9, version: 2 }
    });
    assert.equal(row.design_name, 'Custom Tee');
    assert.equal(row.design_spec_id, 4);
    assert.equal(row.design_spec_version, 3);
    assert.equal(row.measurement_profile_id, 9);
    assert.equal(row.measurement_version, 2);
    assert.equal(row.unit_price, 1500);
});

test('a stock piece has no specification and no sheet, and that is recorded as absent rather than guessed', () => {
    const row = passport.buildAgreement({
        orderId: 8,
        orderItemId: 22,
        item: { id: 60001, name: 'T-Shirt', price: 1500, quantity: 2, product_type: 'stock' }
    });
    assert.equal(row.design_spec_id, null);
    assert.equal(row.design_spec_version, null);
    assert.equal(row.measurement_version, null);
    assert.equal(row.quantity, 2);
});

test('a cancellation without a reason is refused', () => {
    const checked = passport.validateCancellation({ reason: '', requestedBy: 'a@b.c', stage: 'confirmed' });
    assert.equal(checked.ok, false);
    assert.match(checked.errors[0], /reason/i);
});

test('a cancellation without the party who asked is refused', () => {
    const checked = passport.validateCancellation({ reason: 'Customer changed their mind', requestedBy: '', stage: 'confirmed' });
    assert.equal(checked.ok, false);
    assert.ok(checked.errors.some((e) => /party/i.test(e)));
});

test('a cancellation without the stage it happened at is refused', () => {
    const checked = passport.validateCancellation({ reason: 'Fabric unavailable', requestedBy: 'admin@lumina', stage: '' });
    assert.equal(checked.ok, false);
    assert.ok(checked.errors.some((e) => /stage/i.test(e)));
});

test('a complete cancellation keeps the party, the reason and the stage', () => {
    const row = passport.buildCancellation({
        orderId: 12,
        reason: 'Customer changed their mind',
        requestedBy: 'customer@example.com',
        requestedByRole: 'customer',
        stage: 'in_production'
    });
    assert.equal(row.requested_by, 'customer@example.com');
    assert.equal(row.requested_by_role, 'customer');
    assert.equal(row.stage_at_cancel, 'in_production');
    assert.equal(row.reason, 'Customer changed their mind');
});

test('a stage event knows whether it belongs to the order or to one piece', () => {
    const orderLevel = passport.buildStageEvent({ orderId: 3, from: 'pending', to: 'confirmed', actorEmail: 'admin@lumina', actorRole: 'admin' });
    assert.equal(orderLevel.scope, 'order');
    assert.equal(orderLevel.order_item_id, null);
    const itemLevel = passport.buildStageEvent({ orderId: 3, orderItemId: 44, from: null, to: 'in_production', actorEmail: 'admin@lumina' });
    assert.equal(itemLevel.scope, 'item');
    assert.equal(itemLevel.order_item_id, 44);
    assert.equal(itemLevel.from_stage, null);
});

test('the passport view labels every move in the five stages the customer already sees', () => {
    const view = passport.passportView({
        order: { id: 3, order_id: 'LUM-1', status: 'cancelled' },
        agreements: [{
            order_item_id: 44, design_name: 'Custom Tee', product_type: 'made_to_measure',
            design_spec_id: 4, design_spec_version: 2, measurement_profile_id: 9, measurement_version: 1,
            unit_price: '1500.00', quantity: 1, agreed_at: '2026-12-13T00:51:00.000Z'
        }],
        events: [{ scope: 'order', from_stage: 'pending', to_stage: 'confirmed', actor_email: 'admin@lumina', created_at: '2026-12-13T01:00:00.000Z' }],
        cancellation: { requested_by: 'customer@example.com', requested_by_role: 'customer', reason: 'Changed their mind', stage_at_cancel: 'quality_check', created_at: '2026-12-13T02:00:00.000Z' }
    });
    assert.equal(view.agreements[0].specification.version, 2);
    assert.equal(view.agreements[0].measurement.version, 1);
    assert.equal(view.agreements[0].unit_price, 1500);
    assert.equal(view.stages[0].to_label, 'Confirmed');
    assert.equal(view.cancellation.stage_label, 'Quality check');
    assert.equal(view.cancellation.requested_by_role, 'customer');
});

test('an order with no moves and no cancellation reads as empty rather than broken', () => {
    const view = passport.passportView({ order: { id: 1 }, agreements: [], events: [], cancellation: null });
    assert.deepEqual(view.agreements, []);
    assert.deepEqual(view.stages, []);
    assert.equal(view.cancellation, null);
    assert.equal(passport.stageLabel(null), 'Not started');
});

test('the customer reads the same moves in their own words, without a staff address', () => {
    const view = passport.passportView({
        order: { id: 3, order_id: 'LUM-1', status: 'in_production' },
        agreements: [],
        events: [
            { scope: 'order', from_stage: null, to_stage: 'confirmed', actor_email: 'Customer@Example.com', created_at: '2026-12-13T01:00:00.000Z' },
            { scope: 'order', from_stage: 'confirmed', to_stage: 'in_production', actor_email: 'staff@lumina', created_at: '2026-12-13T02:00:00.000Z' }
        ],
        cancellation: { requested_by: 'customer@example.com', requested_by_role: 'customer', reason: 'Changed their mind', stage_at_cancel: 'confirmed', created_at: '2026-12-13T03:00:00.000Z' },
        viewer: 'customer',
        ownerEmail: 'customer@example.com',
        customer: { stages: [], cancel_request: null }
    });
    assert.equal(view.viewer, 'customer');
    assert.equal(view.stages[0].actor, 'you');
    assert.equal(view.stages[1].actor, 'LUMINA');
    assert.equal(view.cancellation.requested_by, 'you');
    assert.ok(view.customer);
});

test('the console still reads the same moves by address', () => {
    const view = passport.passportView({
        order: { id: 3 },
        agreements: [],
        events: [{ scope: 'order', from_stage: 'confirmed', to_stage: 'in_production', actor_email: 'staff@lumina', created_at: '2026-12-13T02:00:00.000Z' }],
        viewer: 'admin',
        ownerEmail: 'customer@example.com'
    });
    assert.equal(view.viewer, 'admin');
    assert.equal(view.stages[0].actor, 'staff@lumina');
});
