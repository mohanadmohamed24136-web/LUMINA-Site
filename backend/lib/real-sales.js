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

// The Cairo day a moment falls on. Egypt is UTC+2 in winter and UTC+3 under the summer
// daylight rule, so the offset is asked for rather than assumed: MySQL's CONVERT_TZ
// with a named zone needs the time-zone tables loaded, so the caller passes the offset
// it has confirmed. Keeping this in one place means a surface cannot quietly use UTC.
function cairoDaySql(column, offsetHours) {
    const hours = Number.isFinite(Number(offsetHours)) ? Number(offsetHours) : 2;
    return 'DATE(DATE_ADD(' + column + ', INTERVAL ' + hours + ' HOUR))';
}

module.exports = { isRealOrder, realOrderSql, cairoDaySql };
