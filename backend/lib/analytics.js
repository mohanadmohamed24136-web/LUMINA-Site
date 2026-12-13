// Numbers that mean something, or a sentence saying they do not.
//
// Every figure here is counted from rows that already exist. Nothing is projected, and
// nothing is shown as a result until there are enough rows for the figure to say
// anything: a rate over two orders is not a rate, it is two orders. The screen reads
// `enough` and prints the note when it is false.

const MIN_SAMPLE = 5;

function round2(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}

// A share, with the count it came from and whether that count is worth reading.
function rate(numerator, denominator, options) {
    const opts = options || {};
    const n = Number(numerator) || 0;
    const d = Number(denominator) || 0;
    const enough = d >= (opts.minSample || MIN_SAMPLE);
    return {
        value: d > 0 ? Math.round((n / d) * 1000) / 10 : null,
        numerator: n,
        denominator: d,
        enough: enough,
        note: enough ? null : (d === 0
            ? 'Nothing recorded yet.'
            : 'Only ' + d + ' recorded, which is too few to read as a rate.')
    };
}

function average(values) {
    const numbers = (values || []).map(Number).filter((value) => Number.isFinite(value));
    if (!numbers.length) return { value: null, count: 0, enough: false, note: 'Nothing recorded yet.' };
    const total = numbers.reduce((sum, value) => sum + value, 0);
    return {
        value: Math.round((total / numbers.length) * 100) / 100,
        count: numbers.length,
        enough: numbers.length >= MIN_SAMPLE,
        note: numbers.length >= MIN_SAMPLE ? null : 'Only ' + numbers.length + ' recorded, which is too few to average.'
    };
}

// A piece is on time when it reached delivery no later than the lead time its listing
// promised. A piece with no lead time recorded is counted as unknown, not as late.
function onTime(items) {
    let onTimeCount = 0;
    let late = 0;
    let unknown = 0;
    for (const item of items || []) {
        const delivered = item.stage_updated_at ? new Date(item.stage_updated_at) : null;
        const created = item.order_created_at ? new Date(item.order_created_at) : null;
        const days = Number(item.lead_time_days);
        if (!delivered || !created || !Number.isFinite(days) || days <= 0) { unknown += 1; continue; }
        const due = new Date(created.getTime());
        due.setDate(due.getDate() + days);
        if (delivered.getTime() <= due.getTime()) onTimeCount += 1;
        else late += 1;
    }
    const measured = onTimeCount + late;
    const result = rate(onTimeCount, measured, {});
    result.unknown = unknown;
    result.late = late;
    // Both facts matter: the sample may be thin, and some pieces may be uncountable.
    const notes = [];
    if (result.note) notes.push(result.note);
    if (unknown > 0) notes.push(unknown + ' delivered piece(s) have no lead time on their listing, so they are not counted either way.');
    result.note = notes.length ? notes.join(' ') : null;
    return result;
}

// What the order was estimated to cost against what the customer was charged. The
// margin is the difference, and it is only computed for pieces that carry an estimate
// with real cost lines; a quote-only estimate is skipped and counted.
function marginAgainstEstimate(estimates) {
    let totalCost = 0;
    let totalCharged = 0;
    let counted = 0;
    let skipped = 0;
    for (const row of estimates || []) {
        const cost = row.cost_total === null || row.cost_total === undefined ? NaN : Number(row.cost_total);
        const charged = row.total === null || row.total === undefined ? NaN : Number(row.total);
        if (!Number.isFinite(cost) || !Number.isFinite(charged) || charged <= 0) { skipped += 1; continue; }
        totalCost += cost;
        totalCharged += charged;
        counted += 1;
    }
    const enough = counted >= MIN_SAMPLE;
    return {
        counted: counted,
        skipped: skipped,
        cost: round2(totalCost),
        charged: round2(totalCharged),
        margin: counted ? round2(totalCharged - totalCost) : null,
        margin_rate: counted && totalCharged > 0 ? Math.round(((totalCharged - totalCost) / totalCharged) * 1000) / 10 : null,
        enough: enough,
        note: enough ? null : (counted === 0
            ? 'No order carries an estimate with cost lines yet.'
            : 'Only ' + counted + ' order(s) carry an estimate, which is too few to read as a margin.')
    };
}

// Cancellations, with the reasons actually given. A reason nobody wrote is not a
// category, so it is counted as "no reason recorded".
function cancellationSummary(orders, cancellations) {
    const cancelled = (orders || []).filter((order) => String(order.status || '') === 'cancelled').length;
    const reasons = {};
    for (const row of cancellations || []) {
        const key = String(row.reason || '').trim() || 'no reason recorded';
        reasons[key] = (reasons[key] || 0) + 1;
    }
    const share = rate(cancelled, (orders || []).length, {});
    share.reasons = Object.keys(reasons).map((reason) => ({ reason: reason, count: reasons[reason] }))
        .sort((a, b) => b.count - a.count);
    return share;
}


// One sentence that accounts for every row left out, so the screen never understates
// how much of the history is ours rather than a customer's.
function excludedNote(simulatedCount, markedCount) {
    const total = (Number(simulatedCount) || 0) + (Number(markedCount) || 0);
    if (!total) return 'No test or verification orders are recorded yet, so every figure above is from real orders.';
    const parts = [];
    if (Number(simulatedCount) > 0) parts.push(simulatedCount + ' from the simulated checkout');
    if (Number(markedCount) > 0) parts.push(markedCount + ' marked as our own verification runs');
    return total + ' order(s) are left out of every figure above (' + parts.join(' and ') + '): they are real rows, not real sales.';
}

module.exports = { excludedNote, MIN_SAMPLE, rate, average, onTime, marginAgainstEstimate, cancellationSummary, round2 };
