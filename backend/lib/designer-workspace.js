// The designer's own workspace: what is waiting, what is being made, what is due,
// and what their pieces are worth.
//
// Two rules hold this file together.
//   1. Every number comes from real order rows. Nothing is padded, and an empty
//      studio reads as zero rather than as a broken panel.
//   2. The platform's own money never appears here. Earnings are the price of the
//      designer's pieces as agreed on the order. The cost estimate, the margin and
//      the supplier lines live in the pricing module and are not read by this one,
//      so there is nothing to leak even by accident.

const MAKING_STAGES = ['in_production', 'quality_check'];
const DONE_STAGES = ['delivery'];
const CLOSED_ORDER_STATUSES = ['cancelled', 'refunded', 'returned'];
const DUE_SOON_DAYS = 7;

function round2(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}

function addDays(date, days) {
    const copy = new Date(date.getTime());
    copy.setDate(copy.getDate() + Number(days));
    return copy;
}

// When a piece is promised. The listing carries the lead time; an order taken
// before the column existed has none, and says so instead of guessing a date.
function dueAt(createdAt, leadTimeDays) {
    if (!createdAt) return null;
    const days = Number(leadTimeDays);
    if (!Number.isFinite(days) || days <= 0) return null;
    const start = createdAt instanceof Date ? createdAt : new Date(createdAt);
    if (Number.isNaN(start.getTime())) return null;
    return addDays(start, days);
}

// Where one piece stands, in the customer's five stages.
function pieceState(item) {
    const orderStatus = String((item && item.order_status) || '').toLowerCase();
    if (CLOSED_ORDER_STATUSES.includes(orderStatus)) return 'cancelled';
    const stage = String((item && item.production_stage) || '').toLowerCase();
    if (DONE_STAGES.includes(stage) || orderStatus === 'delivered') return 'delivered';
    if (MAKING_STAGES.includes(stage)) return 'making';
    return 'new';
}

function summarise(input) {
    const items = (input && input.items) || [];
    const capacity = (input && input.capacity) || {};
    const now = input && input.now ? new Date(input.now) : new Date();
    const soonEdge = addDays(now, DUE_SOON_DAYS);

    const counts = { new_orders: 0, making: 0, delivered: 0 };
    const money = { live: 0, delivered: 0 };
    let dueSoon = 0;
    let overdue = 0;
    const deadlines = [];

    for (const item of items) {
        const state = pieceState(item);
        const quantity = Number(item.quantity) || 1;
        const value = round2((Number(item.price) || 0) * quantity);

        if (state === 'cancelled') continue;
        if (state === 'delivered') {
            counts.delivered += 1;
            money.delivered = round2(money.delivered + value);
            continue;
        }
        money.live = round2(money.live + value);
        if (state === 'making') counts.making += 1;
        else counts.new_orders += 1;

        const due = dueAt(item.order_created_at, item.lead_time_days);
        if (!due) continue;
        if (due.getTime() < now.getTime()) overdue += 1;
        else if (due.getTime() <= soonEdge.getTime()) dueSoon += 1;
        deadlines.push({
            order_id: item.order_id,
            order_code: item.order_code || null,
            product_name: item.product_name || null,
            state: state,
            due_at: due.toISOString(),
            late: due.getTime() < now.getTime()
        });
    }

    deadlines.sort((a, b) => new Date(a.due_at) - new Date(b.due_at));

    const limit = capacity.max_active_pieces === null || capacity.max_active_pieces === undefined
        ? null
        : Number(capacity.max_active_pieces);
    const inProgress = counts.new_orders + counts.making;
    const paused = Number(capacity.paused) === 1;

    return {
        counts: {
            new_orders: counts.new_orders,
            making: counts.making,
            in_progress: inProgress,
            delivered: counts.delivered,
            due_soon: dueSoon,
            overdue: overdue
        },
        earnings: {
            live: money.live,
            delivered: money.delivered,
            total: round2(money.live + money.delivered),
            currency: (input && input.currency) || 'EGP'
        },
        deadlines: deadlines.slice(0, 8),
        capacity: {
            max_active_pieces: limit,
            paused: paused,
            in_progress: inProgress,
            remaining: limit === null ? null : Math.max(limit - inProgress, 0),
            at_capacity: limit !== null && inProgress >= limit,
            accepting: !paused && (limit === null || inProgress < limit)
        }
    };
}

// The sentence a customer reads at checkout when a studio has stopped taking work.
// It names the studio and the reason, and never mentions the limit's number as if
// it were the customer's business.
function capacityMessage(studioName, capacity) {
    const name = studioName || 'This designer';
    if (capacity && Number(capacity.paused) === 1) {
        return name + ' has paused new orders for now. Try again in a few days, or choose another piece.';
    }
    return name + ' is at capacity and is not taking new orders right now. Try again in a few days, or choose another piece.';
}

module.exports = {
    MAKING_STAGES,
    DUE_SOON_DAYS,
    dueAt,
    pieceState,
    summarise,
    capacityMessage
};
