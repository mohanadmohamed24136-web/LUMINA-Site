// Circular: what happens to a piece after it has been worn.
//
// A request is only possible on a piece the customer actually received, and it stays
// tied to that piece: its order, its item, and the measurement sheet version it was cut
// from. The trail is a list of states with who moved it and when, because "it was fixed"
// without a name and a date is not a record.

const SERVICES = ['alteration', 'repair', 'redesign'];

const SERVICE_LABELS = {
    alteration: 'Alteration',
    repair: 'Repair',
    redesign: 'Redesign'
};

const STATES = ['requested', 'quoted', 'accepted', 'in_work', 'completed', 'declined'];

// Who may move a request from one state to the next. A customer asks and accepts; the
// studio quotes, works and completes.
const TRANSITIONS = {
    requested: { quoted: ['designer', 'admin'], declined: ['designer', 'admin'] },
    quoted: { accepted: ['customer'], declined: ['customer', 'designer', 'admin'] },
    accepted: { in_work: ['designer', 'admin'] },
    in_work: { completed: ['designer', 'admin'] },
    completed: {},
    declined: {}
};

function canMove(fromState, toState, role) {
    const allowed = (TRANSITIONS[fromState] || {})[toState];
    if (!allowed) return false;
    return allowed.includes(role);
}

// A piece is eligible when the customer has it: the order says delivered, or the piece
// itself reached the delivery stage.
function isReceived(order, item) {
    if (!order) return false;
    if (String(order.status || '') === 'delivered') return true;
    return String((item && item.production_stage) || '') === 'delivery';
}

function cleanService(value) {
    const service = String(value || '').trim().toLowerCase();
    return SERVICES.includes(service) ? service : null;
}

// What the customer wrote, and what the studio is answering, both have a floor: a
// request that says "fix it" cannot be quoted, and a quote with no note is a number
// with nothing behind it.
function cleanRequest(input) {
    const body = input || {};
    const service = cleanService(body.service);
    const reason = String(body.reason || '').trim().slice(0, 1000);
    const details = String(body.details || '').trim().slice(0, 2000);
    const errors = [];
    // A refusal travels with its code so the page can say it in the reader's language.
    // The sentences stay as they were, in the same order, for anything that reads them.
    const codes = [];
    if (!service) { errors.push('Choose what this is: an alteration, a repair or a redesign.'); codes.push('circular_service_required'); }
    if (reason.length < 15) { errors.push('Say what is wrong or what you want changed, in a sentence.'); codes.push('circular_reason_required'); }
    return { service: service, reason: reason, details: details, errors: errors, codes: codes };
}

function cleanQuote(input) {
    const body = input || {};
    const amount = Number(body.amount);
    const note = String(body.note || '').trim().slice(0, 500);
    const errors = [];
    const codes = [];
    if (!Number.isFinite(amount) || amount <= 0) { errors.push('A quote needs an amount above zero.'); codes.push('circular_quote_amount'); }
    if (note.length < 10) { errors.push('Say what the price covers: a number with no note is a guess.'); codes.push('circular_quote_note'); }
    return { amount: Math.round(amount * 100) / 100, note: note, errors: errors, codes: codes };
}

// The sheet version a piece was cut from. If the stored snapshot no longer matches the
// version recorded at request time, the request says so rather than pretending.
function versionCheck(snapshotValues, versionValues) {
    const a = JSON.stringify(snapshotValues || {});
    const b = JSON.stringify(versionValues || {});
    return { matches: a === b, cut_values: snapshotValues || null };
}

function stageLabel(request) {
    if (!request) return 'unknown';
    const map = {
        requested: 'Waiting for a quote',
        quoted: 'Quoted, waiting for the customer',
        accepted: 'Accepted, waiting to start',
        in_work: 'In the studio',
        completed: 'Done',
        declined: 'Declined'
    };
    return map[request.state] || request.state;
}

module.exports = {
    SERVICES,
    SERVICE_LABELS,
    STATES,
    TRANSITIONS,
    canMove,
    isReceived,
    cleanService,
    cleanRequest,
    cleanQuote,
    versionCheck,
    stageLabel
};
