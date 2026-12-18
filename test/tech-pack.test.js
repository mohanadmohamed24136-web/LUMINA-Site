const test = require('node:test');
const assert = require('node:assert');
const reading = require('../backend/lib/tech-pack');

const DOC = 'LUMINA TECH PACK Style LM-1042. Chest width 54 cm. Shoulder width 46 cm. Sleeve length 62 cm.';

function payload(text, promptTokens) {
    return { result: { response: text, usage: { prompt_tokens: promptTokens } }, success: true };
}

test('reading is off unless the deployment turns it on', () => {
    assert.equal(reading.readingEnabled({}), false);
    assert.equal(reading.readingEnabled({ TECH_PACK_READING: 'off' }), false);
    assert.equal(reading.readingEnabled({ TECH_PACK_READING: 'on' }), true);
});

test('a request needs the image and the text layer it will be checked against', () => {
    const empty = reading.validateRequest({});
    assert.ok(empty.errors.length >= 2);
    const noText = reading.validateRequest({ image: 'AAAA' });
    assert.match(noText.errors[0], /text is required/);
    const ok = reading.validateRequest({ image: 'data:image/png;base64,AAAA', document_text: DOC });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.mime, 'image/png');
});

test('a model that answers without the image is refused, not believed', () => {
    // llama-4-scout in the real account: 37 prompt tokens for a full-page document,
    // and a confident answer that was never about the document.
    const ignored = payload('Chest width: 54 cm\nShoulder width: 46 cm\nSleeve length: 62 cm', 37);
    assert.equal(reading.sawImage(ignored), false);
    const verdict = reading.assess(ignored, { documentText: DOC, fields: [] });
    assert.equal(verdict.accepted, false);
    assert.equal(verdict.reason, 'model-did-not-see-image');
});

test('a blank page that produced an invented table is refused, even though the image was seen', () => {
    // The real answer to a blank white image: three measurements that were not there.
    const invented = payload('Width: 6.5 cm\nLength: 10.5 cm\nHeight: 3.5 cm', 6430);
    assert.equal(reading.sawImage(invented), true);
    const verdict = reading.assess(invented, { documentText: '', fields: [] });
    assert.equal(verdict.accepted, false);
    // No text layer at all: nothing to check against, so nothing is accepted.
    assert.ok(['not-in-document', 'model-refused', 'nothing-parsed'].indexOf(verdict.reason) >= 0);
    const withText = reading.assess(invented, { documentText: DOC, fields: [] });
    assert.equal(withText.accepted, false);
    assert.equal(withText.reason, 'not-in-document');
    assert.equal(withText.refused.length, 3);
});

test('one unchecked value refuses the whole reading', () => {
    const mixed = payload('Chest width: 54 cm\nShoulder width: 46 cm\nSleeve length: 71 cm', 6430);
    const verdict = reading.assess(mixed, { documentText: DOC, fields: [] });
    assert.equal(verdict.accepted, false);
    assert.equal(verdict.reason, 'not-in-document');
    assert.equal(verdict.refused.length, 1);
    assert.equal(verdict.refused[0].label, 'Sleeve length');
});

test('a reading that matches the document is accepted, and stays unconfirmed', () => {
    const good = payload('Chest width: 54 cm\nShoulder width: 46 cm\nSleeve length: 62 cm', 6430);
    const verdict = reading.assess(good, { documentText: DOC, fields: [] });
    assert.equal(verdict.accepted, true);
    assert.equal(verdict.rows.length, 3);
    assert.equal(verdict.rows[0].value, 54);
    assert.equal(verdict.rows[0].unit, 'cm');
});

test('a model that says it cannot see is refused with its own reason', () => {
    const refused = payload("I'm a large language model, I don't have the capability to directly view or access images.", 6430);
    const verdict = reading.assess(refused, { documentText: DOC, fields: [] });
    assert.equal(verdict.accepted, false);
    assert.equal(verdict.reason, 'model-refused');
});

test('an empty answer is a refusal, not an empty reading', () => {
    const verdict = reading.assess({ result: {} }, { documentText: DOC, fields: [] });
    assert.equal(verdict.accepted, false);
    assert.equal(verdict.reason, 'model-returned-nothing');
});

test('values are read as numbers with their unit, and prose is not a row', () => {
    const rows = reading.parseRows('- **Chest width**: 54 cm\nNote: the value looks legible.\nShoulder width: 46cm');
    assert.equal(rows.length, 2);
    assert.equal(rows[0].label, 'Chest width');
    assert.equal(rows[0].value, 54);
    assert.equal(rows[1].unit, 'cm');
});
