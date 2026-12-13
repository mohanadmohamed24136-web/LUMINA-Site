const test = require('node:test');
const assert = require('node:assert');
const prov = require('../backend/lib/field-provenance');

test('an estimate never reads as a measurement', () => {
    const line = prov.provenanceLine({ source: 'ai_estimated', confirmed_at: '2026-12-13T00:00:00Z', review_status: 'unreviewed' });
    assert.match(line, /Estimated from photos/);
    assert.match(line, /Not measured/);
    assert.match(line, /Do not treat it as a measurement/);
    assert.equal(/Measured and entered/.test(line), false);
});

test('a measured number names its source and the day it was confirmed', () => {
    const line = prov.provenanceLine({ source: 'customer_entered', confirmed_at: '2026-12-13T09:30:00Z', review_status: 'cleared' });
    assert.match(line, /Measured and entered by the customer/);
    assert.match(line, /on 2026-12-13/);
    assert.match(line, /Reviewed and cleared/);
});

test('a number with no mark says it has no source rather than guessing', () => {
    const fields = prov.fieldView({ fields: [{ key: 'chest', label_en: 'Chest', label_ar: 'الصدر', min: 60, max: 180 }] }, { chest: 102 }, []);
    assert.equal(fields[0].source, null);
    assert.equal(fields[0].estimated, false);
    assert.match(fields[0].provenance, /No source recorded/);
    assert.equal(fields[0].value, 102);
});

test('the fields come back in the garment order with their marks attached', () => {
    const garment = { fields: [
        { key: 'neck', label_en: 'Neck', label_ar: 'الرقبة', min: 30, max: 55 },
        { key: 'chest', label_en: 'Chest', label_ar: 'الصدر', min: 60, max: 180 }
    ] };
    const marks = [{ field_key: 'chest', source: 'recheck', confirmed_at: '2026-12-12T00:00:00Z', review_status: 'flagged' }];
    const fields = prov.fieldView(garment, { neck: 40, chest: 104 }, marks);
    assert.deepEqual(fields.map((f) => f.key), ['neck', 'chest']);
    assert.equal(fields[1].source, 'recheck');
    assert.match(fields[1].provenance, /Re-measured by the customer/);
    assert.equal(fields[1].review_status, 'flagged');
    assert.equal(fields[0].value, 40);
});

test('the version source maps onto the vocabulary without inventing one', () => {
    assert.equal(prov.sourceFromVersionSource('tape'), 'customer_entered');
    assert.equal(prov.sourceFromVersionSource('garment'), 'garment');
    assert.equal(prov.sourceFromVersionSource('camera_assisted'), 'camera_assisted');
    assert.equal(prov.sourceFromVersionSource('recheck'), 'recheck');
    assert.equal(prov.sourceFromVersionSource('something_else'), 'unknown');
});
