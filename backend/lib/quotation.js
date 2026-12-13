// The quotation promise.
//
// A quotation is a numbered thread against one piece of one order. The designer says
// what it costs, how long it takes and what that includes. The customer accepts it or
// asks a question. After an acceptance, a change of price opens the next revision,
// which needs its own acceptance: the order keeps pointing at the revision the
// customer actually agreed to until they agree to a newer one. A revision with an
// expiry date stops being acceptable when it lapses, and says so rather than
// disappearing.

const STATES = ['sent', 'accepted', 'question', 'declined', 'superseded', 'expired'];

const LABELS = {
    sent: 'Waiting for the customer',
    accepted: 'Accepted by the customer',
    question: 'Customer asked a question',
    declined: 'Declined',
    superseded: 'Replaced by a newer revision',
    expired: 'Expired before it was accepted'
};

function label(state) {
    return LABELS[state] || 'Waiting for the customer';
}

function round2(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}

function clean(input) {
    const price = round2(input && input.price);
    const leadDays = Number(input && input.lead_time_days);
    const includes = String((input && input.includes) || '').trim().slice(0, 900);
    const note = String((input && input.note) || '').trim().slice(0, 500);
    let expiresAt = null;
    const rawExpiry = input && input.expires_at ? String(input.expires_at).trim() : '';
    const errors = [];
    if (!(price > 0)) errors.push('A quotation needs a price above zero.');
    if (!Number.isFinite(leadDays) || leadDays < 1 || leadDays > 365) errors.push('A quotation needs a lead time in whole days, from 1 to 365.');
    if (includes.length < 5) errors.push('Say what the price includes: at least a short sentence.');
    if (rawExpiry) {
        const parsed = new Date(rawExpiry);
        if (Number.isNaN(parsed.getTime())) errors.push('That expiry date could not be read.');
        else if (parsed.getTime() <= Date.now()) errors.push('An expiry date has to be in the future.');
        else expiresAt = parsed;
    }
    return { price: price, lead_time_days: Number.isFinite(leadDays) ? Math.round(leadDays) : null, includes: includes, note: note || null, expires_at: expiresAt, errors: errors };
}

// Whether this revision can still be accepted by the customer.
function acceptable(revision, now) {
    if (!revision) return false;
    const state = String(revision.state || '');
    if (state !== 'sent' && state !== 'question') return false;
    if (!revision.expires_at) return true;
    const due = new Date(revision.expires_at);
    if (Number.isNaN(due.getTime())) return true;
    return due.getTime() > (now ? new Date(now).getTime() : Date.now());
}

function isExpired(revision, now) {
    if (!revision || !revision.expires_at) return false;
    const due = new Date(revision.expires_at);
    if (Number.isNaN(due.getTime())) return false;
    if (!['sent', 'question'].includes(String(revision.state || ''))) return false;
    return due.getTime() <= (now ? new Date(now).getTime() : Date.now());
}

// A change that must open a new revision: anything that moves the price, the lead
// time or what is included, once the current revision has been accepted.
function needsNewRevision(current, next) {
    if (!current || current.state !== 'accepted') return false;
    return round2(current.price) !== round2(next.price)
        || Number(current.lead_time_days) !== Number(next.lead_time_days)
        || String(current.includes || '').trim() !== String(next.includes || '').trim();
}

// The picture the customer and the designer both read: the current revision, the one
// the order actually carries, and the trail behind them.
function thread(revisions, acceptedRevisionId, now) {
    const rows = (revisions || []).slice().sort((a, b) => Number(a.revision) - Number(b.revision));
    const current = rows.length ? rows[rows.length - 1] : null;
    const accepted = rows.filter((row) => Number(row.id) === Number(acceptedRevisionId))[0] || null;
    return {
        current: current ? revisionView(current, now) : null,
        accepted: accepted ? revisionView(accepted, now) : null,
        // The order carries the accepted revision, which is not always the newest one.
        carries: accepted ? accepted.revision : null,
        revisions: rows.map((row) => revisionView(row, now))
    };
}

function revisionView(row, now) {
    const state = isExpired(row, now) ? 'expired' : String(row.state || 'sent');
    return {
        id: row.id,
        revision: Number(row.revision),
        price: round2(row.price),
        lead_time_days: row.lead_time_days === null || row.lead_time_days === undefined ? null : Number(row.lead_time_days),
        includes: row.includes || null,
        note: row.note || null,
        expires_at: row.expires_at || null,
        state: state,
        label: label(state),
        can_accept: acceptable(row, now),
        sent_by: row.sent_by || null,
        sent_at: row.sent_at || null,
        accepted_at: row.accepted_at || null,
        question: row.question || null,
        question_at: row.question_at || null,
        answer: row.answer || null,
        answered_at: row.answered_at || null
    };
}

module.exports = { STATES, LABELS, label, clean, acceptable, isExpired, needsNewRevision, thread, revisionView };
