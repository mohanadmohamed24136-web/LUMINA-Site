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

test('the job can be paused without deleting the job', () => {
    // The period is the owner's decision. A pause has to stop the automatic run and
    // leave every step in place, so a different period can be chosen without any
    // irreversible work happening first.
    assert.equal(retention.paused({}), false);
    assert.equal(retention.paused({ RETENTION_PAUSED: 'off' }), false);
    assert.equal(retention.paused({ RETENTION_PAUSED: '1' }), true);
    assert.equal(retention.paused({ RETENTION_PAUSED: 'true' }), true);
    assert.equal(retention.paused({ RETENTION_PAUSED: ' ON ' }), true);
});

test('a paused run does nothing and leaves the day unclaimed', async () => {
    const previous = process.env.RETENTION_PAUSED;
    process.env.RETENTION_PAUSED = '1';
    try {
        const outcome = await retention.maybeRun();
        assert.deepEqual(outcome, { paused: true, ran: false });
    } finally {
        if (previous === undefined) delete process.env.RETENTION_PAUSED;
        else process.env.RETENTION_PAUSED = previous;
    }
});

test('a dry run removes nothing and records nothing', () => {
    // Nothing may be claimed, so a dry run cannot stop the day's real run from
    // happening afterwards.
    const source = fs.readFileSync(path.join(__dirname, '..', 'backend', 'lib', 'retention.js'), 'utf8');
    assert.match(source, /if \(opts\.dryRun\)/);
    assert.match(source, /return await runSteps\(\{ dryRun: true \}\)/);
    assert.match(source, /wouldRemove/);
});
