const test = require('node:test');
const assert = require('node:assert');
const q = require('../backend/lib/quotation');

const NOW = '2026-12-13T09:00:00.000Z';

function revision(overrides) {
    return Object.assign({
        id: 1, revision: 1, price: '1500.00', lead_time_days: 14,
        includes: 'Fabric, sewing and delivery', state: 'sent',
        expires_at: null, sent_by: 'rania@example.com', sent_at: '2026-12-13T08:00:00.000Z'
    }, overrides);
}

test('a quotation needs a price, a lead time and a line saying what it includes', () => {
    assert.equal(q.clean({}).errors.length, 3);
    assert.equal(q.clean({ price: 0, lead_time_days: 10, includes: 'Fabric and sewing' }).errors.length, 1);
    const ok = q.clean({ price: '1500.00', lead_time_days: '14', includes: 'Fabric, sewing and delivery' });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.price, 1500);
    assert.equal(ok.lead_time_days, 14);
});

test('an expiry date in the past is refused, and a future one is kept', () => {
    const past = q.clean({ price: 10, lead_time_days: 5, includes: 'Fabric and sewing', expires_at: '2020-01-01' });
    assert.match(past.errors[0], /future/);
    const future = q.clean({ price: 10, lead_time_days: 5, includes: 'Fabric and sewing', expires_at: '2099-01-01' });
    assert.deepEqual(future.errors, []);
    assert.ok(future.expires_at instanceof Date);
});

test('a lapsed revision stops being acceptable and says it expired', () => {
    const lapsed = revision({ expires_at: '2026-12-01T00:00:00.000Z' });
    assert.equal(q.isExpired(lapsed, NOW), true);
    assert.equal(q.acceptable(lapsed, NOW), false);
    assert.equal(q.revisionView(lapsed, NOW).state, 'expired');
    assert.equal(q.revisionView(lapsed, NOW).label, 'Expired before it was accepted');
});

test('a revision with no expiry stays open, and an accepted one is closed to acceptance', () => {
    assert.equal(q.acceptable(revision({}), NOW), true);
    assert.equal(q.acceptable(revision({ state: 'accepted' }), NOW), false);
    assert.equal(q.acceptable(revision({ state: 'superseded' }), NOW), false);
});

test('a price change after acceptance needs a new revision; the same terms do not', () => {
    const accepted = revision({ state: 'accepted' });
    assert.equal(q.needsNewRevision(accepted, { price: 1600, lead_time_days: 14, includes: 'Fabric, sewing and delivery' }), true);
    assert.equal(q.needsNewRevision(accepted, { price: 1500, lead_time_days: 20, includes: 'Fabric, sewing and delivery' }), true);
    assert.equal(q.needsNewRevision(accepted, { price: 1500, lead_time_days: 14, includes: 'Fabric and sewing only' }), true);
    assert.equal(q.needsNewRevision(accepted, { price: 1500, lead_time_days: 14, includes: 'Fabric, sewing and delivery' }), false);
    assert.equal(q.needsNewRevision(revision({ state: 'sent' }), { price: 1 }), false);
});

test('the order carries the revision the customer accepted, not the newest one', () => {
    const revisions = [
        revision({ id: 11, revision: 1, state: 'accepted', accepted_at: '2026-12-13T08:30:00.000Z' }),
        revision({ id: 12, revision: 2, price: '1700.00', state: 'sent' })
    ];
    const view = q.thread(revisions, 11, NOW);
    assert.equal(view.current.revision, 2);
    assert.equal(view.accepted.revision, 1);
    assert.equal(view.carries, 1);
    assert.equal(view.current.can_accept, true);
    assert.equal(view.accepted.can_accept, false);
});

test('a thread with no acceptance carries nothing yet', () => {
    const view = q.thread([revision({})], null, NOW);
    assert.equal(view.accepted, null);
    assert.equal(view.carries, null);
    assert.equal(view.revisions.length, 1);
});
