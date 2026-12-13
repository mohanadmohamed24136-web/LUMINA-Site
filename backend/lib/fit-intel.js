// Fit intelligence: what a customer's numbers have done over time, which changes are
// unusual, which numbers are missing or impossible, and how a delivered piece's feedback
// lines up with the numbers it was cut from.
//
// Everything here is arithmetic on rows that exist. There is no confidence percentage
// anywhere: a percentage would be a number nothing measured, and the reasons are more
// useful than a score. Where there is not enough history to say something is unusual,
// the code says that instead.

const { garmentOrNull } = require('./measurement-fit');

// A correction this big or bigger is worth a second look. These are the thresholds the
// reasons quote, so the admin can disagree with the rule rather than with a black box.
const CHANGE_ALERT_CM = { circumference: 4, length: 3 };
// Below this, a move back the other way is noise in how a tape sits, not instability.
const REVERSE_MIN_CM = 1;

function parseValues(value) {
    if (!value) return {};
    if (typeof value === 'object') return value;
    try { return JSON.parse(value); } catch (err) { return {}; }
}

function num(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function round1(value) { return Math.round(value * 10) / 10; }

// One series per field, oldest version first, with every change between consecutive
// versions kept as its own fact.
function historyByField(garment, versions) {
    const fields = (garment ? garment.fields : []).map((f) => ({ key: f.key, label: f.label_en, kind: f.kind }));
    const known = new Set(fields.map((f) => f.key));
    const ordered = (versions || []).slice().sort((a, b) => Number(a.version) - Number(b.version));
    const series = {};
    for (const field of fields) {
        const points = [];
        for (const version of ordered) {
            const value = num(parseValues(version.values_json)[field.key]);
            if (value === null) continue;
            points.push({
                version: Number(version.version),
                value: value,
                at: version.created_at || null,
                source: version.source || null,
                by: version.changed_by || null
            });
        }
        const changes = [];
        for (let i = 1; i < points.length; i += 1) {
            const before = points[i - 1];
            const after = points[i];
            changes.push({
                field: field.key,
                label: field.label,
                from: before.value,
                to: after.value,
                delta: round1(after.value - before.value),
                from_version: before.version,
                to_version: after.version,
                at: after.at
            });
        }
        series[field.key] = {
            key: field.key,
            label: field.label,
            kind: field.kind,
            points: points,
            changes: changes,
            latest: points.length ? points[points.length - 1].value : null,
            total_change: points.length > 1 ? round1(points[points.length - 1].value - points[0].value) : 0
        };
    }
    // Numbers on the sheet that this garment does not define. Named, not dropped.
    const extra = [];
    for (const version of ordered) {
        for (const key of Object.keys(parseValues(version.values_json))) {
            if (!known.has(key) && !extra.some((e) => e.key === key)) {
                extra.push({ key: key, first_version: Number(version.version) });
            }
        }
    }
    return { fields: fields.map((f) => series[f.key]), extra_fields: extra, version_count: ordered.length };
}

// Which of those changes are unusual, and the rule each one broke.
function flagUnusualChanges(history) {
    const flags = [];
    const fields = (history && history.fields) || [];
    for (const field of fields) {
        const limit = CHANGE_ALERT_CM[field.kind] || CHANGE_ALERT_CM.length;
        for (const change of field.changes) {
            if (Math.abs(change.delta) > limit) {
                flags.push({
                    field: field.key,
                    label: field.label,
                    kind: 'large_change',
                    severity: 'high',
                    reason: field.label + ' moved ' + change.delta + ' cm between version ' + change.from_version +
                        ' and version ' + change.to_version + ', past the ' + limit + ' cm this record treats as an ordinary correction.',
                    detail: change
                });
            }
        }
        // Up then down, both moves real: the number is not settled.
        for (let i = 1; i < field.changes.length; i += 1) {
            const previous = field.changes[i - 1];
            const current = field.changes[i];
            const flipped = (previous.delta > 0 && current.delta < 0) || (previous.delta < 0 && current.delta > 0);
            if (flipped && Math.abs(previous.delta) >= REVERSE_MIN_CM && Math.abs(current.delta) >= REVERSE_MIN_CM) {
                flags.push({
                    field: field.key,
                    label: field.label,
                    kind: 'reversed',
                    severity: 'medium',
                    reason: field.label + ' went ' + (previous.delta > 0 ? 'up' : 'down') + ' ' + Math.abs(previous.delta) +
                        ' cm at version ' + previous.to_version + ' and then back ' + (current.delta > 0 ? 'up' : 'down') + ' ' +
                        Math.abs(current.delta) + ' cm at version ' + current.to_version + ', so the number is not settled.',
                    detail: current
                });
            }
        }
    }
    return flags;
}

// Numbers that are missing, or that cannot all be true at once. Each problem names the
// rule it broke, so a person can check the rule rather than trust a verdict.
function checkConsistency(garment, values, heightCm) {
    const problems = [];
    if (!garment) {
        return { problems: [{ kind: 'unknown_garment', field: null, reason: 'This sheet does not name a garment type this record knows, so no rule can be applied to its numbers.' }] };
    }
    const clean = parseValues(values);
    // A sheet nobody has filled in yet is empty, not eight separate problems. Saying that
    // once is the honest reading of a draft.
    const anyNumber = garment.fields.some((f) => num(clean[f.key]) !== null);
    if (!anyNumber) {
        return {
            problems: [{
                kind: 'empty_sheet',
                field: null,
                label: null,
                reason: 'No number has been entered on this sheet yet, so there is nothing to check.'
            }]
        };
    }
    const known = new Set(garment.fields.map((f) => f.key));
    for (const field of garment.fields) {
        const value = num(clean[field.key]);
        if (value === null) {
            problems.push({
                kind: 'missing',
                field: field.key,
                label: field.label_en,
                reason: field.label_en + ' is not on this sheet. It is required for a ' + garment.label_en.toLowerCase() + '.'
            });
            continue;
        }
        if (value < field.min || value > field.max) {
            problems.push({
                kind: 'out_of_range',
                field: field.key,
                label: field.label_en,
                reason: field.label_en + ' is ' + value + ' cm, outside the ' + field.min + ' to ' + field.max + ' cm this record accepts for a ' + garment.label_en.toLowerCase() + '.'
            });
        }
        const height = num(heightCm);
        if (height && value > height) {
            problems.push({
                kind: 'taller_than_person',
                field: field.key,
                label: field.label_en,
                reason: field.label_en + ' is ' + value + ' cm but the recorded height is ' + height + ' cm, and a measurement cannot be longer than the person.'
            });
        }
    }
    for (const key of Object.keys(clean)) {
        if (!known.has(key) && num(clean[key]) !== null) {
            problems.push({
                kind: 'unknown_field',
                field: key,
                label: key,
                reason: 'The sheet carries "' + key + '", which a ' + garment.label_en.toLowerCase() + ' sheet does not define, so nothing here checks it.'
            });
        }
    }
    // Inside leg shorter than outside leg is true of anyone standing up; when the two
    // numbers disagree the pair cannot both be right.
    if (garment.key === 'trousers') {
        const inseam = num(clean.inseam);
        const outseam = num(clean.outseam);
        if (inseam !== null && outseam !== null && inseam >= outseam) {
            problems.push({
                kind: 'inseam_not_shorter',
                field: 'inseam',
                label: 'Inside leg',
                reason: 'Inside leg is ' + inseam + ' cm and outside leg is ' + outseam + ' cm. The inside leg is always the shorter of the two, so one of these numbers is wrong.'
            });
        }
    }
    return { problems: problems };
}

// What a re-measure should ask about. The admin still decides: this fills the same
// review request the recheck loop already reads, and pressing the button is theirs.
function remeasureSuggestion(flags, consistency) {
    const problems = (consistency && consistency.problems) || [];
    // An empty draft needs filling in, not re-measuring: there is nothing to correct yet.
    if (problems.length && problems.every((p) => p.kind === 'empty_sheet')) {
        return {
            needed: false,
            fields: [],
            note: 'This sheet has no numbers on it yet, so there is nothing to re-measure. It needs filling in first.'
        };
    }
    const wanted = [];
    for (const problem of problems) {
        if (problem.field && ['missing', 'out_of_range', 'taller_than_person', 'inseam_not_shorter'].includes(problem.kind) && !wanted.includes(problem.field)) {
            wanted.push(problem.field);
        }
    }
    for (const flag of flags || []) {
        if (flag.field && !wanted.includes(flag.field)) wanted.push(flag.field);
    }
    if (!wanted.length) {
        return {
            needed: false,
            fields: [],
            note: 'Nothing here needs a re-measure: no number is missing, out of range, impossible next to another, or moved further than the record treats as ordinary.'
        };
    }
    const reasons = [];
    for (const problem of problems) {
        if (problem.field && wanted.includes(problem.field)) reasons.push(problem.reason);
    }
    for (const flag of flags || []) {
        if (wanted.includes(flag.field)) reasons.push(flag.reason);
    }
    return {
        needed: true,
        fields: wanted,
        note: 'Ask about ' + wanted.join(', ') + '. ' + reasons.join(' '),
        customer_note: 'Please check these numbers again: ' + wanted.join(', ') + '. Everything else on your sheet stays as it is.'
    };
}

// What the customer said after wearing the piece, next to the numbers it was cut from.
// A fit result is a fact somebody reported; it is never turned into a score.
function compareWithFeedback(garment, versions, feedback) {
    const ordered = (versions || []).slice().sort((a, b) => Number(a.version) - Number(b.version));
    const rows = [];
    for (const entry of feedback || []) {
        const cutVersion = Number(entry.profile_version);
        const cut = ordered.filter((v) => Number(v.version) === cutVersion)[0] || null;
        const cutValues = cut ? parseValues(cut.values_json) : {};
        const latest = ordered.length ? parseValues(ordered[ordered.length - 1].values_json) : {};
        const areas = entry.areas_json ? parseValues(entry.areas_json) : (Array.isArray(entry.areas) ? entry.areas : []);
        const areaKeys = Array.isArray(areas) ? areas : Object.keys(areas);
        const related = [];
        for (const key of areaKeys) {
            const field = garment ? garment.fields.filter((f) => f.key === key)[0] : null;
            const cutValue = num(cutValues[key]);
            const latestValue = num(latest[key]);
            related.push({
                field: key,
                label: field ? field.label_en : key,
                cut_value: cutValue,
                current_value: latestValue,
                changed_since: (cutValue !== null && latestValue !== null) ? round1(latestValue - cutValue) : null
            });
        }
        const sentences = [];
        sentences.push('Piece ' + (entry.order_item_id || '') + ' was cut from version ' + cutVersion +
            ' and the customer reported it as ' + String(entry.fit_result || 'not recorded').replace(/_/g, ' ') + '.');
        for (const rel of related) {
            sentences.push(rel.label + ' was ' + (rel.cut_value === null ? 'not recorded' : rel.cut_value + ' cm') + ' on that version' +
                (rel.changed_since === null ? ', and there is nothing to compare it with now.' :
                    (rel.changed_since === 0 ? ', and it has not changed since.' : ', and it is now ' + rel.current_value + ' cm (' + (rel.changed_since > 0 ? '+' : '') + rel.changed_since + ' cm).')));
        }
        if (entry.length_ok !== null && entry.length_ok !== undefined) {
            sentences.push(entry.length_ok ? 'The length was reported as right.' : 'The length was reported as wrong.');
        }
        rows.push({
            order_item_id: entry.order_item_id || null,
            profile_version: cutVersion,
            fit_result: entry.fit_result || null,
            areas: areaKeys,
            related: related,
            length_ok: entry.length_ok === null || entry.length_ok === undefined ? null : Number(entry.length_ok) === 1,
            would_repeat: entry.would_repeat === null || entry.would_repeat === undefined ? null : Number(entry.would_repeat) === 1,
            note: entry.note || null,
            at: entry.created_at || null,
            sentences: sentences
        });
    }
    const tight = rows.filter((r) => r.fit_result === 'too_tight').length;
    const loose = rows.filter((r) => r.fit_result === 'too_loose').length;
    const suitable = rows.filter((r) => r.fit_result === 'suitable').length;
    let summary;
    if (!rows.length) {
        summary = 'No delivered piece cut from this sheet has feedback yet, so there is nothing to compare.';
    } else {
        summary = rows.length + ' piece(s) with feedback: ' + suitable + ' suitable, ' + tight + ' too tight, ' + loose + ' too loose.';
    }
    return { rows: rows, summary: summary };
}

module.exports = {
    CHANGE_ALERT_CM,
    historyByField,
    flagUnusualChanges,
    checkConsistency,
    remeasureSuggestion,
    compareWithFeedback,
    garmentOrNull
};
