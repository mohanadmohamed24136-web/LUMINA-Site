const test = require('node:test');
const assert = require('node:assert');
const rules = require('../backend/lib/circular');

test('a request is only for a piece the customer received', () => {
    assert.equal(rules.isReceived({ status: 'delivered' }, {}), true);
    assert.equal(rules.isReceived({ status: 'confirmed' }, { production_stage: 'delivery' }), true);
    assert.equal(rules.isReceived({ status: 'confirmed' }, { production_stage: 'in_production' }), false);
    assert.equal(rules.isReceived(null, {}), false);
});

test('who may move a request, and who may not', () => {
    assert.equal(rules.canMove('requested', 'quoted', 'designer'), true);
    assert.equal(rules.canMove('requested', 'quoted', 'customer'), false);
    assert.equal(rules.canMove('quoted', 'accepted', 'customer'), true);
    assert.equal(rules.canMove('quoted', 'accepted', 'designer'), false);
    assert.equal(rules.canMove('accepted', 'in_work', 'designer'), true);
    assert.equal(rules.canMove('in_work', 'completed', 'admin'), true);
    assert.equal(rules.canMove('completed', 'in_work', 'admin'), false);
    assert.equal(rules.canMove('requested', 'completed', 'admin'), false);
});

test('a request with no service or no sentence is refused', () => {
    const empty = rules.cleanRequest({});
    assert.equal(empty.errors.length, 2);
    assert.match(empty.errors[0], /alteration, a repair or a redesign/);
    const short = rules.cleanRequest({ service: 'repair', reason: 'fix it' });
    assert.equal(short.errors.length, 1);
    const good = rules.cleanRequest({ service: 'Alteration', reason: 'The sleeve is two centimetres too long on the left arm.' });
    assert.deepEqual(good.errors, []);
    assert.equal(good.service, 'alteration');
});

test('a quote needs an amount and a sentence, not a number alone', () => {
    assert.equal(rules.cleanQuote({ amount: 0, note: 'x' }).errors.length, 2);
    assert.equal(rules.cleanQuote({ amount: 350 }).errors.length, 1);
    const good = rules.cleanQuote({ amount: 350.456, note: 'Shorten the left sleeve and re-press' });
    assert.deepEqual(good.errors, []);
    assert.equal(good.amount, 350.46);
});

test('the cut version is matched against the snapshot, and says when it does not match', () => {
    assert.equal(rules.versionCheck({ chest: 100 }, { chest: 100 }).matches, true);
    assert.equal(rules.versionCheck({ chest: 100 }, { chest: 102 }).matches, false);
    assert.equal(rules.versionCheck(null, {}).matches, true);
});

test('every state has a plain label', () => {
    assert.equal(rules.stageLabel({ state: 'quoted' }), 'Quoted, waiting for the customer');
    assert.equal(rules.stageLabel({ state: 'in_work' }), 'In the studio');
    assert.equal(rules.stageLabel(null), 'unknown');
});
