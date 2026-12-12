// Fit Passport rules: garment sets, confidence statuses, feedback validation.
// No database, no network: these are the rules that decide what a customer is
// told about their own numbers, so they are tested on their own.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const fit = require('../backend/lib/measurement-fit');

test('the four garments exist with a usable field set', () => {
    assert.deepStrictEqual(fit.GARMENT_ORDER, ['tshirt', 'shirt', 'trousers', 'dress']);
    for (const key of fit.GARMENT_ORDER) {
        const garment = fit.garmentOrNull(key);
        assert.ok(garment, key + ' resolves');
        assert.ok(garment.fields.length >= 4, key + ' has at least four measurements');
        for (const field of garment.fields) {
            assert.ok(field.label_en && field.label_ar, field.key + ' has both labels');
            assert.ok(field.hint_en && field.hint_ar, field.key + ' has both hints');
            assert.ok(field.min > 0 && field.max > field.min, field.key + ' has a sane range');
            assert.ok(['circumference', 'length'].includes(field.kind), field.key + ' has a known kind');
        }
    }
});

test('the blueprint garment sets are covered', () => {
    const keys = (garment) => fit.garmentOrNull(garment).fields.map((f) => f.key);
    assert.ok(keys('shirt').includes('neck') && keys('shirt').includes('sleeve'));
    assert.ok(keys('trousers').includes('inseam') && keys('trousers').includes('outseam'));
    assert.ok(keys('dress').includes('bust') && keys('dress').includes('length'));
});

test('oversized is a fit option', () => {
    assert.ok(fit.FIT_OPTIONS.includes('oversized'));
    assert.ok(fit.FIT_LABELS.oversized.en && fit.FIT_LABELS.oversized.ar);
});

test('an unknown garment falls back to nothing, not to a guess', () => {
    assert.strictEqual(fit.garmentOrNull('galabiya'), null);
});

test('no estimate and no review reads as customer entered', () => {
    const decided = fit.confidenceForField(fit.garmentOrNull('tshirt').fields[0], { sheetStatus: 'draft' });
    assert.strictEqual(decided.status, 'customer_entered');
    assert.ok(decided.reason_en.length > 10);
    assert.ok(decided.reason_ar.length > 10);
});

test('an estimate inside the tolerance reads as camera assisted', () => {
    const decided = fit.confidenceForField(fit.garmentOrNull('tshirt').fields[0], {
        sheetStatus: 'draft', estimate: 101, gap: 1
    });
    assert.strictEqual(decided.status, 'camera_assisted');
    assert.match(decided.reason_en, /101/);
});

test('an estimate outside the tolerance asks the customer to check, with both numbers', () => {
    const decided = fit.confidenceForField(fit.garmentOrNull('tshirt').fields[0], {
        sheetStatus: 'draft', estimate: 112.5, gap: 7.5
    });
    assert.strictEqual(decided.status, 'needs_confirmation');
    assert.match(decided.reason_en, /112\.5/);
    assert.match(decided.reason_en, /7\.5/);
});

test('a contested gap still needs a reviewer, and says so', () => {
    const decided = fit.confidenceForField(fit.garmentOrNull('tshirt').fields[0], {
        sheetStatus: 'draft', estimate: 112.5, gap: 7.5, contested: true
    });
    assert.strictEqual(decided.status, 'needs_confirmation');
    assert.match(decided.reason_en, /reviewer/i);
});

test('reviewer decisions override the estimate', () => {
    const field = fit.garmentOrNull('tshirt').fields[0];
    assert.strictEqual(fit.confidenceForField(field, { sheetStatus: 'cleared', estimate: 101, gap: 1 }).status, 'professionally_verified');
    const recheck = fit.confidenceForField(field, { sheetStatus: 're_measure', reviewNote: 'Measure the chest again, please.' });
    assert.strictEqual(recheck.status, 'recheck_recommended');
    assert.match(recheck.reason_en, /chest/);
    const flagged = fit.confidenceForField(field, { sheetStatus: 'flagged' });
    assert.strictEqual(flagged.status, 'needs_confirmation');
});

test('a whole sheet is reported field by field, in the garment order, with counts', () => {
    const sheet = {
        status: 'draft',
        values: { chest: 100, shoulder: 45, length: 70 },
        estimates: { dimensions: { chest: { estimate: 101, gap: 1 }, shoulder: { estimate: 52, gap: 7 } } },
        flags: { contested: [] }
    };
    const reading = fit.confidenceForSheet(fit.garmentOrNull('tshirt'), sheet);
    assert.strictEqual(reading.fields.length, 6);
    assert.strictEqual(reading.fields[0].key, 'chest');
    assert.strictEqual(reading.fields[0].status, 'camera_assisted');
    assert.strictEqual(reading.fields[1].status, 'needs_confirmation');
    assert.strictEqual(reading.fields[2].value, 70);
    assert.strictEqual(reading.fields[5].value, null);
    assert.strictEqual(reading.counts.camera_assisted, 1);
    assert.strictEqual(reading.counts.needs_confirmation, 1);
    assert.strictEqual(reading.counts.customer_entered, 4);
});

test('feedback accepts the three results and rejects anything else', () => {
    const garment = fit.garmentOrNull('trousers');
    assert.deepStrictEqual(fit.validateFeedback(garment, { fit_result: 'suitable' }).errors, []);
    assert.ok(fit.validateFeedback(garment, { fit_result: 'fine' }).errors.length === 1);
    assert.ok(fit.validateFeedback(garment, { fit_result: 'too_tight', areas: ['chest'] }).errors[0].includes('chest'));
    assert.deepStrictEqual(fit.validateFeedback(garment, { fit_result: 'too_loose', areas: ['waist', 'inseam'] }).errors, []);
});

test('feedback booleans are read strictly and the note is capped', () => {
    const garment = fit.garmentOrNull('tshirt');
    const read = fit.validateFeedback(garment, {
        fit_result: 'too_tight', length_ok: 'true', would_repeat: 0, note: 'x'.repeat(900)
    });
    assert.strictEqual(read.value.length_ok, 1);
    assert.strictEqual(read.value.would_repeat, 0);
    assert.strictEqual(read.value.note.length, 500);
    const empty = fit.validateFeedback(garment, { fit_result: 'suitable' });
    assert.strictEqual(empty.value.length_ok, null);
    assert.strictEqual(empty.value.would_repeat, null);
});

test('the version source records what produced the numbers', () => {
    assert.strictEqual(fit.versionSource({ method: 'tape' }), 'tape');
    assert.strictEqual(fit.versionSource({ method: 'garment' }), 'garment');
    assert.strictEqual(fit.versionSource({ method: 'tape', estimates: { dimensions: { chest: {} } } }), 'camera_assisted');
    assert.strictEqual(fit.versionSource({ method: 'tape', estimates: { dimensions: {} } }), 'tape');
});

test('the schema guard still declares the tables and columns this feature needs', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'backend', 'routes', 'measurements.js'), 'utf8');
    for (const needle of [
        'CREATE TABLE IF NOT EXISTS measurement_versions',
        'CREATE TABLE IF NOT EXISTS measurement_feedback',
        "['confirmed_at'",
        "['garment_type'",
        "['source'"
    ]) {
        assert.ok(source.includes(needle), 'missing from the schema guard: ' + needle);
    }
});
