// Design-to-Make rules: specification validation, versioning and the approval
// match that decides whether a piece may enter production.

const test = require('node:test');
const assert = require('node:assert');

const rules = require('../backend/lib/design-spec');

const complete = {
    fabric: 'Cotton 180 gsm',
    colour: 'Off white',
    construction: 'Straight cut, side seams, single patch pocket.',
    finishing: 'Double-stitched hem, pressed.',
    complexity: 'moderate'
};

test('a complete specification validates and keeps its values', () => {
    const checked = rules.validateSpec(complete);
    assert.deepStrictEqual(checked.errors, []);
    assert.strictEqual(checked.values.fabric, 'Cotton 180 gsm');
    assert.strictEqual(checked.values.complexity, 'moderate');
});

test('each required field is named when it is missing', () => {
    const checked = rules.validateSpec({ fabric: 'Cotton' });
    assert.strictEqual(checked.errors.length, 4);
    assert.ok(checked.errors.some((e) => e.includes('Colour')));
    assert.deepStrictEqual(rules.missingFields(checked.values).sort(), ['colour', 'complexity', 'construction', 'finishing'].sort());
});

test('optional fields may be left empty', () => {
    const checked = rules.validateSpec(complete);
    assert.deepStrictEqual(checked.errors, []);
    assert.strictEqual(checked.values.fit_notes, undefined);
});

test('complexity has to be one of the three words', () => {
    const checked = rules.validateSpec(Object.assign({}, complete, { complexity: 'very hard' }));
    assert.strictEqual(checked.errors.length, 1);
    assert.ok(checked.errors[0].includes('complexity'));
});

test('a field over its limit is rejected rather than truncated silently', () => {
    const checked = rules.validateSpec(Object.assign({}, complete, { colour: 'x'.repeat(200) }));
    assert.strictEqual(checked.errors.length, 1);
    assert.ok(checked.errors[0].includes('Colour'));
});

test('versions count saves, so the first save is version 1', () => {
    assert.strictEqual(rules.nextVersion(0), 1);
    assert.strictEqual(rules.nextVersion(1), 2);
    assert.strictEqual(rules.nextVersion('3'), 4);
    assert.strictEqual(rules.nextVersion(null), 1);
    assert.strictEqual(rules.nextVersion(undefined), 1);
});

test('an approval only covers the version it was given for', () => {
    assert.strictEqual(rules.approvalMatches(3, 3), true);
    assert.strictEqual(rules.approvalMatches(4, 3), false);
    assert.strictEqual(rules.approvalMatches(0, 0), false);
    assert.strictEqual(rules.approvalMatches(2, null), false);
});

test('the feasibility checklist raises reasons, never verdicts', () => {
    const rules = require('../backend/lib/design-spec');
    const empty = rules.feasibilitySuggestions({}, 'shirt');
    const keys = empty.map((item) => item.key);
    assert.ok(keys.includes('missing_fabric'));
    assert.ok(keys.includes('construction_missing'));
    assert.ok(keys.includes('finishing_missing'));
    for (const item of empty) assert.ok(item.why && item.why.length > 10);

    const thin = rules.feasibilitySuggestions({ fabric: 'linen', construction: 'as discussed', finishing: 'standard' }, 'shirt');
    assert.ok(thin.map((i) => i.key).includes('fabric_detail'));
    assert.ok(thin.map((i) => i.key).includes('construction_thin'));
    assert.ok(thin.map((i) => i.key).includes('closures_unclear'));

    const complete = rules.feasibilitySuggestions({
        fabric: 'cotton 180 gsm', construction: 'set-in sleeve, mother of pearl buttons down the front, patch pocket, straight hem',
        finishing: 'single needle topstitch, 2 cm hem', fabric_metres: '1.6', complexity: 'moderate'
    }, 'shirt');
    assert.deepEqual(complete.map((i) => i.key), []);

    const eye = rules.feasibilitySuggestions({
        fabric: 'silk 22 momme', construction: 'hand-finished beaded bodice with pleated drape', finishing: 'rolled hem',
        fabric_metres: '2.2', complexity: 'moderate'
    }, 'dress');
    assert.ok(eye.map((i) => i.key).includes('designer_eye'));
});

test('reference views say what they are', () => {
    const rules = require('../backend/lib/design-spec');
    const views = rules.referenceViews({ reference_front_url: 'a.png', reference_back_url: null });
    assert.equal(views.front, 'a.png');
    assert.equal(views.back, null);
    assert.match(views.note, /not a promise/);
});
