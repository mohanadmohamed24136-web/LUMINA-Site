const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const retention = require('../backend/lib/retention');

const policy = fs.readFileSync(path.join(__dirname, '..', 'LUMINA', 'privacy.html'), 'utf8');

test('the policy names the body measurements, not only the order', () => {
    assert.match(policy, /measurement/i);
    assert.match(policy, /measurement sheets/i);
    assert.match(policy, /the numbers you enter or accept/i);
});

test('the policy names the images that are stored, and the one that is not', () => {
    assert.match(policy, /profile photo/i);
    assert.match(policy, /company logo/i);
    assert.match(policy, /generated in the studio/i);
    assert.match(policy, /never uploaded/i);
});

test('the period the policy states is the period the code enforces', () => {
    assert.ok(retention.RULES.orphanMeasurementDays > 0);
    assert.ok(
        policy.includes('deleted within ' + retention.RULES.orphanMeasurementDays + ' days'),
        'privacy.html must state the same number of days the retention run uses'
    );
});

test('the policy says the retention is enforced, not only intended', () => {
    assert.match(policy, /enforced by the site itself/i);
});

test('the day key is the local date, so a run cannot be claimed twice in a day', () => {
    const day = new Date(2026, 11, 19, 23, 30);
    assert.equal(retention.todayKey(day), '2026-12-19');
    const next = new Date(2026, 11, 20, 0, 10);
    assert.equal(retention.todayKey(next), '2026-12-20');
});
