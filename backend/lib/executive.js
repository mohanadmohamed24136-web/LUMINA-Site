// The executive figures, and the ones that cannot be figured.
//
// Every number here is a sum, a count or a ratio over rows that exist. Where the rows
// cannot support a figure, the answer is a sentence, not a zero and not a guess. The
// rates use the same sample floor as the rest of the console, so a share over three
// orders is never printed as if it were a result.

const rules = require('./analytics');

const MIN_SAMPLE = rules.MIN_SAMPLE;

function round2(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}

// Booked, collected, and the gap between them. A manual payment marks the order paid in
// full, so it is counted as collected; a made-to-measure order records only a deposit at
// that point, and the deposit is kept as its own line rather than added on top.
function moneyLines(input) {
    const data = input || {};
    const booked = round2(data.booked);
    const collected = round2(data.collected);
    const cancelledValue = round2(data.cancelledValue);
    const orders = Number(data.orderCount) || 0;
    // Every order row, including the cancelled and test ones. Without it, a store whose
    // orders are all cancelled would be described as never having had an order at all.
    const allOrders = Number(data.allOrderCount) || 0;
    const deposits = { count: Number(data.depositCount) || 0, value: round2(data.depositValue) };
    const gap = round2(booked - collected);
    return {
        booked: {
            value: booked,
            orders: orders,
            orders_on_record: allOrders,
            note: orders
                ? 'Every order that is not cancelled and not a test order.'
                : (allOrders
                    ? 'Nothing counts as booked: all ' + allOrders + ' orders on record are cancelled or test orders.'
                    : 'No order has been placed yet, so booked value is zero because nothing exists, not because nothing sold.')
        },
        collected: {
            value: collected,
            manual_orders: Number(data.manualCount) || 0,
            note: collected === 0 && booked > 0
                ? 'Orders exist but no payment is recorded against them, so nothing is collected yet.'
                : 'Money recorded against an order, which is the only payment that carries an order id.'
        },
        ledger: {
            rows: Number(data.ledgerRows) || 0,
            value: round2(data.ledgerValue),
            tied_rows: Number(data.ledgerTiedRows) || 0,
            tied_value: round2(data.ledgerTiedValue),
            note: (Number(data.ledgerRows) || 0) === 0
                ? 'Every order payment in the ledger names its order, so nothing is left unattributable.'
                : 'Payments written before the ledger carried an order id. They cannot be matched to the order they paid for, so they are shown here and not counted as collected.'
        },
        gap: {
            value: gap,
            note: orders === 0
                ? (allOrders
                    ? 'Nothing is booked: every order on record is cancelled or a test order, so there is nothing to be behind on.'
                    : 'No order exists, so there is nothing booked and nothing to be behind on.')
                : (gap === 0
                    ? 'Booked and collected agree to the piaster.'
                    : 'Booked value with no payment recorded against it. Not a debt and not a refund: it is the part of the book nobody has marked paid.')
        },
        deposits: {
            count: deposits.count,
            value: deposits.value,
            note: 'Made-to-measure orders whose deposit is marked paid. Shown apart from collected because a manual payment records the order as paid in full while only the deposit has moved.'
        },
        cancelled: {
            value: cancelledValue,
            note: 'Value of the orders that were cancelled. Left out of booked.'
        },
        average_order: (() => {
            const average = orders ? round2(booked / orders) : null;
            return {
                value: average,
                count: orders,
                enough: orders >= MIN_SAMPLE,
                note: orders >= MIN_SAMPLE ? null : (orders === 0 ? 'No order to average.' : 'Only ' + orders + ' order(s): an average over so few says more about luck than about pricing.')
            };
        })()
    };
}

// What went wrong and what it cost, from the three tables that record it: fit cases
// (defect, repair, alteration), fabric substitutions, and circular requests.
function modificationLines(input) {
    const data = input || {};
    const cases = data.cases || [];
    const byKind = {};
    let costRecorded = 0;
    let costMissing = 0;
    let open = 0;
    for (const entry of cases) {
        const kind = String(entry.kind || 'unknown');
        byKind[kind] = (byKind[kind] || 0) + 1;
        if (String(entry.status || '') !== 'resolved') open += 1;
        if (entry.cost_egp === null || entry.cost_egp === undefined) costMissing += 1;
        else costRecorded += Number(entry.cost_egp) || 0;
    }
    const substitutions = data.substitutions || [];
    let substitutionDelta = 0;
    let substitutionUnknown = 0;
    for (const row of substitutions) {
        if (row.price_delta === null || row.price_delta === undefined) substitutionUnknown += 1;
        else substitutionDelta += Number(row.price_delta) || 0;
    }
    const circular = data.circular || [];
    const circularByState = {};
    for (const row of circular) {
        const state = String(row.status || 'unknown');
        circularByState[state] = (circularByState[state] || 0) + 1;
    }
    return {
        fit_cases: {
            total: cases.length,
            by_kind: byKind,
            open: open,
            cost_recorded: round2(costRecorded),
            cost_missing: costMissing,
            note: cases.length
                ? 'Cases the studio opened on a delivered piece. Cost is counted only where somebody wrote a number: ' + costMissing + ' case(s) have none.'
                : 'No defect, repair or alteration case has been recorded.'
        },
        substitutions: {
            total: substitutions.length,
            price_delta: round2(substitutionDelta),
            unknown_delta: substitutionUnknown,
            note: substitutions.length
                ? 'Fabric changes the customer agreed to. The difference is a change to the quote, not a cost: ' + substitutionUnknown + ' have no comparable price.'
                : 'No fabric change has been recorded.'
        },
        circular: {
            total: circular.length,
            by_state: circularByState,
            note: circular.length ? 'Requests that go through the circular route, by their state.' : 'Nothing has gone through the circular route.'
        },
        total_events: cases.length + substitutions.length + circular.length
    };
}

// The figures a dashboard of this kind usually shows and this one cannot, with the
// reason each one is missing. Written as data so the screen and any report agree.
function cannotCompute(input) {
    const data = input || {};
    const customers = Number(data.customers) || 0;
    const orders = Number(data.orders) || 0;
    return [
        { label: 'Customer acquisition cost', why: 'Nothing records what a customer cost to acquire: no ad spend, no referral source, no campaign row.' },
        { label: 'Retention and repeat rate', why: 'Repeat buying needs customers with more than one order over time. There are ' + customers + ' customer(s) and ' + orders + ' order(s) on record, which is not a history to measure a rate on.' },
        { label: 'Lifetime value', why: 'Lifetime value is retention multiplied by margin, and both are missing, so any number here would be invented.' },
        { label: 'Conversion rate', why: 'There is no record of visits, so a conversion rate would have no denominator.' },
        { label: 'Refunds', why: 'A refund is not a row anywhere: cancellations are recorded, money going back out is not.' },
        { label: 'Growth over time', why: 'Growth needs several months of orders. Everything on record falls in one period, so a trend line would be a drawing.' }
    ];
}

module.exports = {
    MIN_SAMPLE,
    moneyLines,
    modificationLines,
    cannotCompute
};
