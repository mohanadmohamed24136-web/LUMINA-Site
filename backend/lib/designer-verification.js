// Designer verification, the light form.
//
// What this is: a designer shows their work, a person at LUMINA reads it, and the
// state on the record says what happened. What this is not: a gate. Nothing here
// stops a designer publishing a piece or being paid, and nothing here touches an
// identity document. Identity verification is its own, later, licensed thing, and
// this module keeps a field for it that says so plainly.

const STATES = [
    'not_verified',
    'application_submitted',
    'under_review',
    'professionally_reviewed',
    'verified_designer'
];

const LABELS = {
    not_verified: 'Not verified',
    application_submitted: 'Application submitted',
    under_review: 'Under review',
    professionally_reviewed: 'Professionally reviewed',
    verified_designer: 'Verified designer'
};

// A verified designer is re-read once a year unless the admin picks another span.
// The date is stored, so a badge cannot sit on a profile for ever by accident.
const DEFAULT_REREVIEW_DAYS = 365;
const MAX_PIECES = 6;

// The one field that stays empty on purpose.
const IDENTITY = {
    state: 'not_available',
    label: 'Identity verification is not available yet',
    detail: 'Documents and biometric checks need a licence and a provider. This field is kept for that work and is deliberately empty.'
};

function isState(value) {
    return STATES.includes(String(value || ''));
}

function label(state) {
    return LABELS[state] || LABELS.not_verified;
}

// A rejection is a decision with a reason, and the reason is the designer's to read.
function needsNote(state) {
    return state === 'not_verified' || state === 'verified_designer';
}

function addDays(from, days) {
    const start = from instanceof Date ? new Date(from.getTime()) : new Date(from || Date.now());
    start.setDate(start.getDate() + Number(days));
    return start;
}

function rereviewDate(from, days) {
    const span = Number.isFinite(Number(days)) && Number(days) > 0 ? Number(days) : DEFAULT_REREVIEW_DAYS;
    return addDays(from, span);
}

// What the designer's own page says, in one line.
function summary(row, now) {
    const state = row && isState(row.state) ? row.state : 'not_verified';
    const today = now ? new Date(now) : new Date();
    const due = row && row.rereview_due_at ? new Date(row.rereview_due_at) : null;
    const overdue = !!(due && state === 'verified_designer' && due.getTime() < today.getTime());
    return {
        state: state,
        label: label(state),
        badge: state === 'verified_designer' ? 'Verified designer' : (state === 'professionally_reviewed' ? 'Professionally reviewed' : null),
        decision_note: row && row.decision_note ? row.decision_note : null,
        decided_at: row && row.decided_at ? row.decided_at : null,
        submitted_at: row && row.submitted_at ? row.submitted_at : null,
        verification_date: row && row.verification_date ? row.verification_date : null,
        rereview_due_at: row && row.rereview_due_at ? row.rereview_due_at : null,
        rereview_overdue: overdue,
        can_apply: state !== 'under_review',
        identity: IDENTITY
    };
}

// One piece of work, cleaned up. An image is optional: a designer with a statement
// and no photograph can still apply, and a piece with neither is not a piece.
function cleanPiece(input) {
    const title = String((input && input.title) || '').trim().slice(0, 160);
    const note = String((input && input.note) || '').trim().slice(0, 400);
    const image = String((input && input.image_url) || '').trim().slice(0, 900);
    if (!title && !image) return null;
    return { title: title || 'Untitled piece', note: note || null, image_url: image || null };
}

function cleanApplication(input) {
    const statement = String((input && input.statement) || '').trim().slice(0, 1200);
    const link = String((input && input.link) || '').trim().slice(0, 900);
    const rawPieces = Array.isArray(input && input.pieces) ? input.pieces : [];
    const pieces = rawPieces.map(cleanPiece).filter(Boolean).slice(0, MAX_PIECES);
    const errors = [];
    if (statement.length < 40) errors.push('Write a short statement about your work: at least a sentence or two.');
    if (!pieces.length) errors.push('Add at least one piece of work, with a title and a photograph.');
    if (link && !/^https?:\/\//i.test(link)) errors.push('The link must start with http:// or https://');
    return { statement: statement, link: link || null, pieces: pieces, errors: errors };
}

module.exports = {
    STATES,
    LABELS,
    DEFAULT_REREVIEW_DAYS,
    MAX_PIECES,
    IDENTITY,
    isState,
    label,
    needsNote,
    rereviewDate,
    summary,
    cleanPiece,
    cleanApplication
};
