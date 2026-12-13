// The rules behind Occasion Studio that can be decided without a database.
//
// The one that matters most: measurements are private to the person they belong to.
// Not the organiser, not the designer, not another participant. A group project needs
// to know that someone has measured themselves and has approved their own
// specification; it never needs the numbers, so the numbers never leave the row.

const MEASUREMENT_FIELDS = ['height', 'bust', 'waist', 'hips', 'shoulder', 'sleeve', 'inseam', 'neck'];

function normaliseEmail(value) {
    return String(value || '').trim().toLowerCase();
}

function isOrganiser(group, email) {
    if (!group) return false;
    return normaliseEmail(group.organiser_email) === normaliseEmail(email);
}

// What a participant may see about themselves: their own numbers, and nothing else's.
function participantView(member, group) {
    if (!member) return null;
    return {
        email: member.email,
        display_name: member.display_name || null,
        role: member.role,
        joined: !!member.joined_at,
        approved_at: member.approved_at || null,
        approval_note: member.approval_note || null,
        measurements: parseMeasurements(member.measurements),
        measurement_count: measurementCount(member.measurements)
    };
}

// What an organiser may see about a participant: whether the work is done, never the
// numbers. has_measurements is a yes/no, not the values.
function organiserMemberView(member) {
    if (!member) return null;
    return {
        email: member.email,
        display_name: member.display_name || null,
        role: member.role,
        invited_at: member.invited_at || null,
        joined: !!member.joined_at,
        has_measurements: measurementCount(member.measurements) > 0,
        approved: !!member.approved_at,
        approved_at: member.approved_at || null
    };
}

function parseMeasurements(value) {
    if (!value) return {};
    if (typeof value === 'object') return value;
    try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (err) {
        return {};
    }
}

function measurementCount(value) {
    const parsed = parseMeasurements(value);
    return MEASUREMENT_FIELDS.filter((field) => {
        const n = Number(parsed[field]);
        return Number.isFinite(n) && n > 0;
    }).length;
}

// Only the owner reads a measurement value, whoever asks.
function canReadMeasurements(viewerEmail, ownerEmail) {
    const viewer = normaliseEmail(viewerEmail);
    const owner = normaliseEmail(ownerEmail);
    return !!viewer && viewer === owner;
}

function cleanMeasurements(input) {
    const out = {};
    for (const field of MEASUREMENT_FIELDS) {
        const raw = input ? input[field] : null;
        if (raw === null || raw === undefined || raw === '') continue;
        const n = Number(raw);
        if (Number.isFinite(n) && n > 0) out[field] = Math.round(n * 10) / 10;
    }
    return out;
}

// A deadline is a date, so it is compared as a date: a group due today still has today.
function deadlineState(deadline, now) {
    if (!deadline) return { state: 'none', days: null, label: 'No deadline set' };
    // The driver hands a DATE back as a Date object, and String() on that reads
    // "Sat Feb 20", not a date. Normalise first so a real deadline is never lost.
    const text = (deadline instanceof Date && !Number.isNaN(deadline.getTime()))
        ? deadline.toISOString().slice(0, 10)
        : String(deadline).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return { state: 'none', days: null, label: 'No deadline set' };
    // Counted in whole days, so the day of the deadline is still a day to work with.
    const due = Date.parse(text + 'T00:00:00Z');
    if (Number.isNaN(due)) return { state: 'none', days: null, label: 'No deadline set' };
    const today = new Date(now || Date.now());
    const todayStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const days = Math.round((due - todayStart) / 86400000);
    if (days < 0) return { state: 'passed', days, label: 'Deadline passed' };
    if (days === 0) return { state: 'today', days, label: 'Due today' };
    return { state: 'open', days, label: days + ' day' + (days === 1 ? '' : 's') + ' left' };
}

// One quotation for the group, split so the parts add back up to the whole. The last
// participant carries the rounding remainder rather than the total drifting.
function quoteSplit(total, count) {
    const n = Number(count) || 0;
    const amount = Number(total);
    if (n <= 0 || !Number.isFinite(amount) || amount <= 0) return [];
    const each = Math.floor((amount * 100) / n) / 100;
    const parts = [];
    let assigned = 0;
    for (let i = 0; i < n; i++) {
        const part = i === n - 1 ? Math.round((amount - assigned) * 100) / 100 : each;
        parts.push(part);
        assigned = Math.round((assigned + part) * 100) / 100;
    }
    return parts;
}

// The order a group project moves through. Each step is a fact somebody recorded.
function groupStage(group, members, proposals, quotation, orders) {
    if (!group) return 'unknown';
    if (!members || members.length === 0) return 'inviting';
    if (!members.every((m) => m.joined_at)) return 'inviting';
    if (!members.every((m) => measurementCount(m.measurements) > 0)) return 'measuring';
    if (!group.design_direction) return 'direction';
    if (!proposals || proposals.length === 0) return 'designing';
    if (!quotation) return 'quoting';
    if (!members.every((m) => m.approved_at)) return 'approving';
    if (!orders || orders.length === 0) return 'ready';
    return 'in production';
}

module.exports = {
    MEASUREMENT_FIELDS,
    normaliseEmail,
    isOrganiser,
    participantView,
    organiserMemberView,
    parseMeasurements,
    measurementCount,
    canReadMeasurements,
    cleanMeasurements,
    deadlineState,
    quoteSplit,
    groupStage
};
