const test = require('node:test');
const assert = require('node:assert');
const { isTestEmail } = require('../backend/lib/test-accounts');

test('an account made to run a check is not a designer a customer can see', () => {
    assert.equal(isTestEmail('studio.test@lumina-studio.example'), true);
    assert.equal(isTestEmail('qa123@euploading.com'), true);
    assert.equal(isTestEmail('mrixyqqu@guerrillamailblock.com'), true);
    assert.equal(isTestEmail('someone@example.com'), true);
    assert.equal(isTestEmail('qa-walk-7282ac@euploading.com'), true);
});

test('a real designer stays visible, and an empty address is not treated as a test', () => {
    assert.equal(isTestEmail('roronabeel23@gmail.com'), false);
    assert.equal(isTestEmail('huda.mohammed.24146@gmail.com'), false);
    assert.equal(isTestEmail(''), false);
    assert.equal(isTestEmail(null), false);
    assert.equal(isTestEmail('contact@lumina.example.org'), false);
});

test('a local part that only looks like a test word is left alone', () => {
    assert.equal(isTestEmail('testimony@gmail.com'), false);
    assert.equal(isTestEmail('qatar.styles@gmail.com'), false);
});
