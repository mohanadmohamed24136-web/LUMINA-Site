const test = require('node:test');
const assert = require('node:assert');
const intel = require('../backend/lib/fit-intel');

const shirtValues = { neck: 40, chest: 100, shoulder: 46, sleeve: 62, length: 75 };

function versions(list) {
    return list.map((entry, index) => ({
        version: index + 1,
        values_json: JSON.stringify(entry),
        source: index === 0 ? 'customer_entered' : 'recheck',
        changed_by: 'c@example.com',
        created_at: '2026-12-0' + (index + 1) + 'T00:00:00Z'
    }));
}

test('history keeps every version and every change between them', () => {
    const history = intel.historyByField(intel.garmentOrNull('shirt'), versions([shirtValues, Object.assign({}, shirtValues, { chest: 104 })]));
    const chest = history.fields.find((f) => f.key === 'chest');
    assert.equal(chest.points.length, 2);
    assert.equal(chest.changes.length, 1);
    assert.equal(chest.changes[0].delta, 4);
    assert.equal(chest.latest, 104);
    assert.equal(history.version_count, 2);
});

test('one version is not history, and nothing is called unusual on it', () => {
    const history = intel.historyByField(intel.garmentOrNull('shirt'), versions([shirtValues]));
    assert.equal(history.version_count, 1);
    assert.deepEqual(intel.flagUnusualChanges(history), []);
});

test('a change past the stated threshold is flagged with the threshold in the reason', () => {
    const history = intel.historyByField(intel.garmentOrNull('shirt'), versions([shirtValues, Object.assign({}, shirtValues, { chest: 107 })]));
    const flags = intel.flagUnusualChanges(history);
    assert.equal(flags.length, 1);
    assert.equal(flags[0].kind, 'large_change');
    assert.match(flags[0].reason, /7 cm/);
    assert.match(flags[0].reason, /4 cm/);
});

test('a change inside the threshold is not flagged', () => {
    const history = intel.historyByField(intel.garmentOrNull('shirt'), versions([shirtValues, Object.assign({}, shirtValues, { chest: 102 })]));
    assert.deepEqual(intel.flagUnusualChanges(history), []);
});

test('up then down on the same field is flagged as unsettled', () => {
    const history = intel.historyByField(intel.garmentOrNull('shirt'), versions([
        shirtValues,
        Object.assign({}, shirtValues, { sleeve: 66 }),
        Object.assign({}, shirtValues, { sleeve: 62 })
    ]));
    const flags = intel.flagUnusualChanges(history);
    const reversed = flags.filter((f) => f.kind === 'reversed');
    assert.equal(reversed.length, 1);
    assert.match(reversed[0].reason, /not settled/);
});

test('missing numbers are named as missing, not assumed', () => {
    const check = intel.checkConsistency(intel.garmentOrNull('shirt'), { neck: 40, chest: 100 }, null);
    const missing = check.problems.filter((p) => p.kind === 'missing').map((p) => p.field);
    assert.deepEqual(missing.sort(), ['length', 'shoulder', 'sleeve']);
});

test('a measurement longer than the person is impossible and says why', () => {
    const check = intel.checkConsistency(intel.garmentOrNull('shirt'), Object.assign({}, shirtValues, { length: 180 }), 170);
    const problem = check.problems.find((p) => p.kind === 'taller_than_person');
    assert.ok(problem);
    assert.match(problem.reason, /cannot be longer than the person/);
});

test('an inside leg longer than the outside leg is called out', () => {
    const check = intel.checkConsistency(intel.garmentOrNull('trousers'), { waist: 80, hips: 100, inseam: 100, outseam: 95 }, null);
    const problem = check.problems.find((p) => p.kind === 'inseam_not_shorter');
    assert.ok(problem);
    assert.match(problem.reason, /always the shorter/);
});

test('the re-measure suggestion names the fields and fills the customer note', () => {
    const check = intel.checkConsistency(intel.garmentOrNull('shirt'), { neck: 40, chest: 100 }, null);
    const suggestion = intel.remeasureSuggestion([], check);
    assert.equal(suggestion.needed, true);
    assert.deepEqual(suggestion.fields.sort(), ['length', 'shoulder', 'sleeve']);
    assert.match(suggestion.customer_note, /Everything else on your sheet stays as it is/);
});

test('a clean sheet asks for nothing', () => {
    const suggestion = intel.remeasureSuggestion([], intel.checkConsistency(intel.garmentOrNull('shirt'), shirtValues, null));
    assert.equal(suggestion.needed, false);
    assert.deepEqual(suggestion.fields, []);
});

test('feedback is compared against the version it was cut from, in sentences', () => {
    const list = versions([shirtValues, Object.assign({}, shirtValues, { chest: 104 })]);
    const feedback = [{ order_item_id: 7, profile_version: 1, fit_result: 'too_tight', areas_json: JSON.stringify(['chest']), length_ok: 1, would_repeat: 0, created_at: '2026-12-09T00:00:00Z' }];
    const comparison = intel.compareWithFeedback(intel.garmentOrNull('shirt'), list, feedback);
    assert.equal(comparison.rows.length, 1);
    const row = comparison.rows[0];
    assert.equal(row.related[0].cut_value, 100);
    assert.equal(row.related[0].current_value, 104);
    assert.equal(row.related[0].changed_since, 4);
    assert.match(row.sentences[0], /version 1/);
    assert.match(row.sentences[0], /too tight/);
    assert.match(comparison.summary, /1 too tight/);
});

test('no feedback yet says so instead of inventing a comparison', () => {
    const comparison = intel.compareWithFeedback(intel.garmentOrNull('shirt'), versions([shirtValues]), []);
    assert.equal(comparison.rows.length, 0);
    assert.match(comparison.summary, /nothing to compare/);
});

test('nothing here produces a percentage', () => {
    const history = intel.historyByField(intel.garmentOrNull('shirt'), versions([shirtValues, Object.assign({}, shirtValues, { chest: 110 })]));
    const flags = intel.flagUnusualChanges(history);
    const suggestion = intel.remeasureSuggestion(flags, intel.checkConsistency(intel.garmentOrNull('shirt'), shirtValues, null));
    const blob = JSON.stringify({ flags, suggestion, history });
    assert.equal(/%/.test(blob), false);
});

test('a sheet with no numbers is one empty sheet, not eight missing fields', () => {
    const check = intel.checkConsistency(intel.garmentOrNull('shirt'), {}, null);
    assert.equal(check.problems.length, 1);
    assert.equal(check.problems[0].kind, 'empty_sheet');
    assert.match(check.problems[0].reason, /nothing to check/);
});

test('an empty draft is not a re-measure: it needs filling in first', () => {
    const check = intel.checkConsistency(intel.garmentOrNull('shirt'), {}, null);
    const suggestion = intel.remeasureSuggestion([], check);
    assert.equal(suggestion.needed, false);
    assert.deepEqual(suggestion.fields, []);
    assert.match(suggestion.note, /needs filling in first/);
});
