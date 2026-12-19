// The measurement jitter: one transform per profile, the same precision out, and never
// the production database.
const test = require('node:test');
const assert = require('node:assert');
const jitter = require('../backend/scripts/jitter-measurements');

test('it refuses the production database by name', () => {
    for (const name of ['test', 'production', 'lumina']) {
        assert.throws(() => jitter.assertStaging(name), /refusing to jitter/);
    }
    assert.doesNotThrow(() => jitter.assertStaging('lumina_staging'));
});

test('a whole number stays whole, a decimal keeps its decimal', () => {
    const spec = { scale: 1.01, offset: 0.4 };
    assert.equal(jitter.transform(104, spec) % 1, 0);
    assert.ok(Math.abs(jitter.transform(39.5, spec) * 10 - Math.round(jitter.transform(39.5, spec) * 10)) < 1e-9);
});

test('a value never comes back unchanged, even when the move would round away', () => {
    const spec = { scale: 1, offset: 0 };
    assert.notEqual(jitter.transform(50, spec), 50);
});

test('every number in a profile moves by the same transform, so proportions hold', () => {
    const spec = { scale: 1.02, offset: 0.5 };
    const body = { chest: 104, waist: 88, hips: 100, shoulder: 46, height: 175 };
    const moved = jitter.transformValues(body, spec);
    for (const key of Object.keys(body)) {
        const expected = body[key] * spec.scale + spec.offset;
        assert.ok(Math.abs(moved[key] - expected) <= 0.5 + 1e-9, key + ' moved by ' + (moved[key] - body[key]));
    }
    // The order of the fields is the same, so the body still reads as the same shape.
    assert.ok(moved.chest > moved.hips && moved.hips > moved.waist && moved.waist > moved.shoulder);
});

test('non-numeric fields are left alone', () => {
    const moved = jitter.transformValues({ chest: 104, unit: 'cm' }, { scale: 1.01, offset: 0 });
    assert.equal(moved.unit, 'cm');
});

test('a value outside the garment range is reported, not silently kept', () => {
    const problems = jitter.outOfRange('tshirt', { chest: 400 });
    assert.ok(problems.length > 0);
    assert.equal(jitter.outOfRange('tshirt', { chest: 104 }).length, 0);
});

test('every row is written by its own primary key, never by the profile it shares', () => {
    // A profile has several snapshots and they must not overwrite each other: writing by
    // the grouping column set every snapshot of one profile to the last one read.
    for (const source of jitter.SOURCES) {
        assert.equal(source.idColumn, 'id', source.table + ' must be written by id');
        assert.ok(source.keyColumn, source.table + ' still needs a column to group a body by');
    }
});
