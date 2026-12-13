const test = require('node:test');
const assert = require('node:assert');
const rules = require('../backend/lib/test-orders');

test('our own accounts are recognised by address', () => {
    assert.ok(rules.isTestAddress('dodoop863@gmail.com'));
    assert.ok(rules.isTestAddress('studio.test@lumina-studio.example'));
    assert.ok(rules.isTestAddress('qa-verify-1797011053@euploading.com'));
    assert.ok(rules.isTestAddress('lumina.qa.note2.c@example.com'));
    assert.equal(rules.isTestAddress('roronabeel23@gmail.com'), false);
    assert.equal(rules.isTestAddress('mdodo10309@gmail.com'), false);
    assert.equal(rules.isTestAddress(''), false);
});

test('an ordinary customer with "qa" inside a word is not swept in', () => {
    assert.equal(rules.isTestAddress('qaismith@gmail.com'), false);
    assert.equal(rules.isTestAddress('faqar@outlook.com'), false);
});

test('the owner account only counts with every other piece of evidence', () => {
    const base = { user_email: 'mohanad.mohamed.24136@gmail.com', payment_method: 'transfer', status: 'cancelled', created_at: '2026-12-12T10:00:00Z' };
    assert.ok(rules.ownerVerificationOrder(base));
    assert.equal(rules.ownerVerificationOrder(Object.assign({}, base, { status: 'confirmed' })), false);
    assert.equal(rules.ownerVerificationOrder(Object.assign({}, base, { payment_method: 'Stripe Card' })), false);
    assert.equal(rules.ownerVerificationOrder(Object.assign({}, base, { created_at: '2026-11-01T10:00:00Z' })), false);
    assert.equal(rules.ownerVerificationOrder(Object.assign({}, base, { user_email: 'someone@else.com' })), false);
});

test('a real customer order gets no reason at all', () => {
    assert.equal(rules.testReason({ user_email: 'roronabeel23@gmail.com', payment_method: 'transfer', status: 'cancelled', created_at: '2026-12-12T10:00:00Z' }), null);
});

test('a row whose payment method says simulated is ours, and says so', () => {
    const order = { user_email: 'roronabeel23@gmail.com', payment_method: 'Direct Protocol (Simulated)', status: 'delivered', created_at: '2026-06-01T10:00:00Z' };
    assert.ok(rules.simulatedMethodOrder(order));
    assert.match(rules.testReason(order), /simulated checkout/);
    assert.equal(rules.simulatedMethodOrder({ payment_method: 'Stripe Card' }), false);
    assert.equal(rules.simulatedMethodOrder({ payment_method: 'transfer' }), false);
    assert.equal(rules.simulatedMethodOrder({}), false);
});
