// One rule for what counts as a real sale.
//
// Four surfaces used to answer this differently, and one of them showed the answer to
// designers as money. The rule, settled 21 Dec:
//
//   a sale is an order that is neither test nor simulated, counted on the Cairo day,
//   with test winning where the flags disagree, and one helper behind every surface.
//
// "Test wins where the flags disagree" means an order marked as a test is not a sale
// even when nothing else about it looks simulated, and an order whose payment method
// names the simulated checkout is not a sale even when the flag was never set. Both
// flags disagreeing is still not a sale: the safe reading is the one that does not
// count money nobody paid.

const SIMULATED_METHOD = /simulated/i;

// Is this order a real sale? Reads a row, so a caller that already has one does not
// need to re-query.
function isRealOrder(order) {
    if (!order) return false;
    // Test wins: any test flag at all disqualifies the order.
    if (Number(order.is_test_order) === 1 || order.is_test_order === true) return false;
    if (Number(order.payment_simulated) === 1 || order.payment_simulated === true) return false;
    if (SIMULATED_METHOD.test(String((order && order.payment_method) || ''))) return false;
    return true;
}

// The same rule as SQL, for the surfaces that count rows rather than read them. Pass
// the table alias the query uses, or nothing when the columns are unqualified.
function realOrderSql(alias) {
    const a = alias ? String(alias) + '.' : '';
    return '(IFNULL(' + a + 'is_test_order, 0) = 0'
        + ' AND IFNULL(' + a + 'payment_simulated, 0) = 0'
        + " AND LOWER(COALESCE(" + a + "payment_method, '')) NOT LIKE '%simulated%')";
}

// The Cairo day, as a half-open window in UTC.
//
// DATE(created_at) on a UTC timestamp is the UTC day, so an order placed between
// midnight and 2am Cairo lands in the previous day's figures. Egypt is UTC+2 in winter
// and UTC+3 under the summer daylight rule, so the offset is asked for at that date
// rather than hard-coded, and MySQL's time-zone tables are never needed.
function cairoOffsetMinutes(date) {
    const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Cairo', hour12: false,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    const parts = fmt.formatToParts(date).reduce(function (acc, p) { acc[p.type] = p.value; return acc; }, {});
    const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
        Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
    return Math.round((asUtc - date.getTime()) / 60000);
}

// A day key ('2026-12-20') becomes [start, end) in UTC, covering exactly that Cairo day.
function cairoDayRange(dayKey) {
    const parts = String(dayKey).split('-').map(Number);
    const midnightUtcGuess = Date.UTC(parts[0], parts[1] - 1, parts[2], 0, 0, 0);
    const offset = cairoOffsetMinutes(new Date(midnightUtcGuess + 12 * 3600000));
    const start = new Date(midnightUtcGuess - offset * 60000);
    return { start: start, end: new Date(start.getTime() + 24 * 3600000) };
}

module.exports = { isRealOrder, realOrderSql, cairoOffsetMinutes, cairoDayRange };
