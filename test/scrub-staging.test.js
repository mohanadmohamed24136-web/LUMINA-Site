// The staging scrub: it refuses production, it invents stable values, and it knows
// where the personal columns are.
const test = require('node:test');
const assert = require('node:assert');
const scrub = require('../backend/scripts/scrub-staging');

test('it refuses the production database by name', () => {
    for (const name of ['test', 'production', 'lumina']) {
        assert.throws(() => scrub.assertStaging(name), /refusing to scrub/);
    }
});

test('it refuses any database whose name does not say staging', () => {
    assert.throws(() => scrub.assertStaging('scratch'), /does not say staging/);
    assert.doesNotThrow(() => scrub.assertStaging('lumina_staging'));
});

test('the same original maps to the same invented email everywhere', () => {
    const map = scrub.makeMapper('email');
    const first = map('someone@real.example');
    assert.equal(map('someone@real.example'), first);
    assert.notEqual(map('another@real.example'), first);
    assert.match(first, /@example\.invalid$/);
});

test('an already invented value is left alone, so a second run changes nothing', () => {
    const map = scrub.makeMapper('email');
    assert.equal(map('person4@example.invalid'), 'person4@example.invalid');
});

test('every rule names a kind the scrub knows how to write', () => {
    for (const [table, rules] of Object.entries(scrub.RULES)) {
        for (const [column, kind] of Object.entries(rules)) {
            assert.ok(scrub.KINDS.includes(kind), table + '.' + column + ' has unknown kind ' + kind);
        }
    }
});

test('the columns that must never survive a restore are covered', () => {
    assert.equal(scrub.RULES.users.email, 'email');
    assert.equal(scrub.RULES.users.password, 'password');
    assert.equal(scrub.RULES.users.phone, 'phone');
    assert.equal(scrub.RULES.orders.shipping_address, 'address');
    assert.equal(scrub.RULES.orders.shipping_name, 'person');
    assert.equal(scrub.RULES.chat_messages.body, 'text');
    assert.equal(scrub.RULES.orders.user_email, 'email');
});
