const test = require('node:test');
const assert = require('node:assert');
const rules = require('../backend/lib/occasions');

const MEMBER = {
    email: 'Participant@Example.com',
    display_name: 'Participant',
    role: 'participant',
    invite_code: 'ABC123',
    joined_at: '2026-12-13T09:00:00Z',
    measurements: JSON.stringify({ bust: 92, waist: 74, hips: 101 }),
    approved_at: null
};

test('an organiser sees progress, never a measurement value', () => {
    const view = rules.organiserMemberView(MEMBER);
    assert.equal(view.has_measurements, true);
    assert.equal(view.joined, true);
    assert.equal('measurements' in view, false);
    assert.equal(JSON.stringify(view).includes('92'), false);
    assert.equal(JSON.stringify(view).includes('74'), false);
});

test('a participant reads their own numbers and only their own', () => {
    const own = rules.participantView(MEMBER);
    assert.equal(own.measurements.bust, 92);
    assert.equal(own.measurement_count, 3);
    assert.equal(rules.canReadMeasurements('participant@example.com', 'participant@example.com'), true);
    assert.equal(rules.canReadMeasurements('organiser@example.com', 'participant@example.com'), false);
    assert.equal(rules.canReadMeasurements('', 'participant@example.com'), false);
});

test('measurements are cleaned to numbers, and rubbish is dropped', () => {
    assert.deepEqual(rules.cleanMeasurements({ bust: '92.44', waist: 0, hips: 'wide', height: 168 }), { bust: 92.4, height: 168 });
    assert.deepEqual(rules.cleanMeasurements(null), {});
    assert.deepEqual(rules.cleanMeasurements({ bust: -5 }), {});
});

test('the group quotation splits into parts that add back to the total', () => {
    const parts = rules.quoteSplit(1000, 3);
    assert.equal(parts.length, 3);
    assert.equal(Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100, 1000);
    assert.deepEqual(rules.quoteSplit(0, 3), []);
    assert.deepEqual(rules.quoteSplit(100, 0), []);
    assert.equal(rules.quoteSplit(99.99, 7).reduce((a, b) => a + b, 0).toFixed(2), '99.99');
});

test('a deadline is a date, and today is still open', () => {
    assert.equal(rules.deadlineState('2026-12-13', '2026-12-13T08:00:00Z').state, 'today');
    assert.equal(rules.deadlineState('2026-12-12', '2026-12-13T08:00:00Z').state, 'passed');
    assert.equal(rules.deadlineState('2026-12-20', '2026-12-13T08:00:00Z').state, 'open');
    assert.equal(rules.deadlineState(null).state, 'none');
});

test('the stage names the first thing the group is waiting on', () => {
    const group = { organiser_email: 'o@example.com', design_direction: null };
    assert.equal(rules.groupStage(group, [{ joined_at: null, measurements: null }], [], null, []), 'inviting');
    const measured = [{ joined_at: 'x', measurements: JSON.stringify({ bust: 90 }) }];
    assert.equal(rules.groupStage(group, measured, [], null, []), 'direction');
    const directed = { organiser_email: 'o@example.com', design_direction: 'linen, long' };
    assert.equal(rules.groupStage(directed, measured, [], null, []), 'designing');
    assert.equal(rules.groupStage(directed, measured, [{ id: 1 }], null, []), 'quoting');
    assert.equal(rules.groupStage(directed, measured, [{ id: 1 }], { id: 1 }, []), 'approving');
    const approved = [{ joined_at: 'x', measurements: JSON.stringify({ bust: 90 }), approved_at: 'y' }];
    assert.equal(rules.groupStage(directed, approved, [{ id: 1 }], { id: 1 }, []), 'ready');
    assert.equal(rules.groupStage(directed, approved, [{ id: 1 }], { id: 1 }, [{ id: 9 }]), 'in production');
});

test('a deadline that arrives as a Date still reads as a date', () => {
    const asDate = new Date('2027-02-20T00:00:00Z');
    assert.equal(rules.deadlineState(asDate, '2026-12-13T08:00:00Z').state, 'open');
    assert.equal(rules.deadlineState(asDate, '2026-12-13T08:00:00Z').label, '69 days left');
    assert.equal(rules.deadlineState('2027-02-20', '2026-12-13T08:00:00Z').label, '69 days left');
});
