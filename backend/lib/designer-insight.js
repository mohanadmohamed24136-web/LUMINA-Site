// What a designer's calendar and their numbers can honestly say.
//
// Two rules here. A deadline is computed from the order date and the lead time the
// listing promised, because that is the promise that was made. And a rate is only shown
// as a result once there are enough records behind it; below that the screen says how
// many there are and shows nothing that would read as a verdict.

const MIN_SAMPLE = 5;

function promisedDate(createdAt, leadTimeDays) {
    const days = Number(leadTimeDays);
    if (!createdAt || !Number.isFinite(days) || days <= 0) return null;
    const start = createdAt instanceof Date ? createdAt : new Date(createdAt);
    if (Number.isNaN(start.getTime())) return null;
    return new Date(start.getTime() + days * 86400000);
}

function dayText(value) {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
}

// Days between a promised date and now, counted in whole days. Negative means late.
function daysLeft(promised, now) {
    if (!promised) return null;
    const due = promised instanceof Date ? promised : new Date(promised);
    const today = now ? new Date(now) : new Date();
    if (Number.isNaN(due.getTime()) || Number.isNaN(today.getTime())) return null;
    return Math.ceil((due.getTime() - today.getTime()) / 86400000);
}

// A calendar entry carries the promise, where the piece has got to, and when that
// changed. It does not invent milestones the system never recorded.
function calendarEntry(item, now) {
    const promised = promisedDate(item.order_created_at, item.lead_time_days);
    const left = daysLeft(promised, now);
    const delivered = String(item.production_stage || '') === 'delivery';
    return {
        item_id: item.id,
        order_id: item.order_id,
        piece: item.title || item.product_name || 'Piece ' + item.id,
        customer: item.customer_email || null,
        ordered_on: dayText(item.order_created_at),
        promised_by: dayText(promised),
        days_left: left,
        late: !delivered && left !== null && left < 0,
        stage: item.production_stage || 'not started',
        stage_changed_at: dayText(item.stage_updated_at),
        delivered
    };
}

// A rate with the count behind it. Below the sample floor there is no value to show,
// only the number of records, so nobody reads two orders as a track record.
function rate(numerator, denominator, label) {
    const n = Number(numerator) || 0;
    const d = Number(denominator) || 0;
    if (d === 0) return { value: null, numerator: n, denominator: 0, enough: false, note: 'Nothing recorded yet' };
    if (d < MIN_SAMPLE) {
        return { value: null, numerator: n, denominator: d, enough: false, note: 'Not enough records yet: ' + d + ' of ' + MIN_SAMPLE + ' needed' };
    }
    return { value: Math.round((n / d) * 1000) / 10, numerator: n, denominator: d, enough: true, note: n + ' of ' + d };
}

function average(values) {
    const numbers = (values || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (numbers.length === 0) return { value: null, count: 0, enough: false, note: 'No ratings yet' };
    const mean = numbers.reduce((a, b) => a + b, 0) / numbers.length;
    if (numbers.length < MIN_SAMPLE) {
        return { value: null, count: numbers.length, enough: false, note: 'Not enough ratings yet: ' + numbers.length + ' of ' + MIN_SAMPLE + ' needed' };
    }
    return { value: Math.round(mean * 10) / 10, count: numbers.length, enough: true, note: numbers.length + ' ratings' };
}

module.exports = { MIN_SAMPLE, promisedDate, dayText, daysLeft, calendarEntry, rate, average };
