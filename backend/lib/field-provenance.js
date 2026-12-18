// Where each number on a measurement sheet came from, when it was confirmed, and what
// the studio did with it. One rule runs through this file: an estimated number must never
// read as a measured one, in any view, in any wording.

const SOURCE_LABELS = {
    customer_entered: 'Measured and entered by the customer',
    ai_estimated: 'Estimated from photos. Not measured.',
    camera_assisted: 'Entered by the customer, checked against a photo estimate',
    garment: 'Taken from a garment the customer already owns',
    recheck: 'Re-measured by the customer when asked',
    studio_corrected: 'Corrected by the studio',
    unknown: 'Source not recorded'
};

const REVIEW_LABELS = {
    unreviewed: 'Not reviewed yet',
    cleared: 'Reviewed and cleared',
    flagged: 'Flagged for a check',
    held: 'Held before cutting',
    re_measure: 'Re-measure asked for'
};

// The version table records what produced a save; this maps that onto the vocabulary the
// screen speaks, without inventing a source it cannot know.
function sourceFromVersionSource(versionSource) {
    const value = String(versionSource || '');
    if (value === 'camera_assisted') return 'camera_assisted';
    if (value === 'garment') return 'garment';
    if (value === 'tape') return 'customer_entered';
    if (value === 'recheck') return 'recheck';
    return 'unknown';
}

function isEstimated(source) {
    return String(source || '') === 'ai_estimated';
}

// One line a person can read, with the date it was confirmed. An estimate says so in the
// same sentence as the number, so a skim cannot separate the two.
function provenanceLine(mark) {
    const data = mark || {};
    const source = String(data.source || 'unknown');
    let first = SOURCE_LABELS[source] || SOURCE_LABELS.unknown;
    if (data.confirmed_at) {
        const when = new Date(data.confirmed_at);
        if (!Number.isNaN(when.getTime())) first += ' on ' + when.toISOString().slice(0, 10);
    }
    first += '.';
    if (isEstimated(source)) first += ' Do not treat it as a measurement.';
    const review = REVIEW_LABELS[String(data.review_status || 'unreviewed')];
    const second = review ? ' ' + review + '.' : '';
    return (first + second).replace(/\s+/g, ' ').trim();
}

// The marks for a set of fields, in the order the garment lists them. A field with no mark
// says it has none rather than defaulting to something flattering.
function fieldView(garment, values, marks) {
    const byKey = {};
    for (const mark of marks || []) byKey[String(mark.field_key)] = mark;
    const clean = values || {};
    return (garment ? garment.fields : []).map((field) => {
        const raw = clean[field.key];
        const value = raw === undefined || raw === null || raw === '' ? null : Number(raw);
        const mark = byKey[field.key] || null;
        const status = mark ? String(mark.review_status || 'unreviewed') : 'unreviewed';
        return {
            key: field.key,
            label: field.label_en,
            label_ar: field.label_ar,
            value: Number.isFinite(value) ? value : null,
            source: mark ? String(mark.source) : null,
            source_label: mark ? (SOURCE_LABELS[String(mark.source)] || SOURCE_LABELS.unknown) : 'No source recorded',
            estimated: mark ? isEstimated(mark.source) : false,
            confirmed_at: mark ? mark.confirmed_at : null,
            review_status: status,
            review_label: REVIEW_LABELS[status],
            // A designer confirming a number is the only thing that makes it usable
            // for cutting, so it is a field of its own rather than a colour.
            designer_confirmed: status === 'cleared',
            confirmed_by: mark ? (mark.recorded_by || null) : null,
            recorded_at: mark ? (mark.created_at || null) : null,
            note: mark ? mark.note : null,
            provenance: mark ? provenanceLine(mark) : 'No source recorded for this number, so it cannot be called measured or estimated.'
        };
    });
}

// A customer with no tape can take the photo estimate for a field as their own number. Only
// fields they name are taken, only when an estimate exists for that field, and only inside
// the garment's own limits. The caller marks every returned key as an estimate.
function acceptedEstimateValues(garment, aiJson, acceptedKeys) {
    let estimates = aiJson;
    if (typeof estimates === 'string') {
        try { estimates = JSON.parse(estimates); } catch (err) { estimates = null; }
    }
    const dimensions = estimates && estimates.dimensions ? estimates.dimensions : {};
    const fields = (garment && garment.fields) || [];
    const values = {};
    const keys = [];
    for (const rawKey of acceptedKeys || []) {
        const key = String(rawKey);
        const field = fields.filter((item) => item.key === key)[0];
        if (!field) continue;
        const estimate = dimensions[key] ? Number(dimensions[key].estimate) : NaN;
        if (!Number.isFinite(estimate)) continue;
        if (estimate < field.min || estimate > field.max) continue;
        values[key] = Math.round(estimate * 10) / 10;
        keys.push(key);
    }
    return { values, keys };
}

// Submitting a sheet re-marks every field with the save that produced it. A field that
// arrived as a photo estimate must not pick up a measured label on the way through, so the
// estimate marks are carried across the submit and written again after the rest.
function keptEstimateKeys(marks, values) {
    const clean = values || {};
    return (marks || [])
        .filter((mark) => isEstimated(mark && mark.source))
        .map((mark) => String(mark.field_key))
        .filter((key, index, all) => all.indexOf(key) === index && clean[key] !== undefined);
}

module.exports = {
    acceptedEstimateValues,
    keptEstimateKeys,
    SOURCE_LABELS,
    REVIEW_LABELS,
    sourceFromVersionSource,
    isEstimated,
    provenanceLine,
    fieldView
};
