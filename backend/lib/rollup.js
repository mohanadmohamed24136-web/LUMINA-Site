// Yesterday, counted once, kept.
//
// The dashboards count rows as they are asked. That is fine for a live figure and wrong
// for a trend: a number read on Tuesday changes when an old order is marked as a test
// order on Friday. The rollup job writes a day's figures down once, and a wrong day can
// be recomputed deliberately instead of the trend quietly moving.
//
// Only counts and one sum. Test orders are excluded, because a test order is not a sale
// and the store is in test mode: including them would make the storefront's own numbers
// a lie.

const defaultPool = require('../config/db');
const realSales = require('./real-sales');

const METRICS = ['orders_created', 'orders_value_egp', 'transactions_recorded', 'users_created', 'notifications_created'];

function dayKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + month + '-' + day;
}

function yesterdayKey(now) {
    const d = now ? new Date(now) : new Date();
    d.setDate(d.getDate() - 1);
    return dayKey(d);
}

async function countsFor(day, options) {
    const db = (options && options.pool) || defaultPool;
    const key = typeof day === 'string' ? day : dayKey(day);
    // The day is the Cairo day, as a half-open UTC window, so an order placed at 1am
    // Cairo is counted on the day the customer placed it rather than the day before.
    const window = realSales.cairoDayRange(key);
    const real = realSales.realOrderSql();
    const queries = {
        orders_created: 'SELECT COUNT(*) AS n FROM orders WHERE created_at >= ? AND created_at < ? AND ' + real,
        orders_value_egp: 'SELECT COALESCE(SUM(total_amount), 0) AS n FROM orders WHERE created_at >= ? AND created_at < ? AND ' + real,
        // A transaction carries no link to its order, so the same rule cannot be applied
        // to it in full. The one piece of evidence it does carry is its own payment
        // method: the simulated checkout names itself, and that is excluded here. A
        // transaction from a test account is still counted until the table gains a link.
        transactions_recorded: "SELECT COUNT(*) AS n FROM transactions WHERE created_at >= ? AND created_at < ? AND LOWER(COALESCE(payment_method, '')) NOT LIKE '%simulated%'",
        users_created: 'SELECT COUNT(*) AS n FROM users WHERE created_at >= ? AND created_at < ?',
        notifications_created: 'SELECT COUNT(*) AS n FROM notifications WHERE created_at >= ? AND created_at < ?'
    };
    const out = {};
    for (const metric of METRICS) {
        const [rows] = await db.query(queries[metric], [window.start, window.end]);
        out[metric] = Math.round(Number(rows[0].n) || 0);
    }
    return { day: key, metrics: out };
}

// Writes the day's figures, replacing that day's previous figures for the same metrics.
// A day that was already computed is not a reason to skip: the point of a deliberate
// recompute is that the second answer replaces the first.
async function computeDay(day, options) {
    const db = (options && options.pool) || defaultPool;
    const result = await countsFor(day, options);
    for (const metric of METRICS) {
        await db.query(
            'INSERT INTO daily_rollup (day, metric, value, computed_at) VALUES (?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE value = VALUES(value), computed_at = VALUES(computed_at)',
            [result.day, metric, result.metrics[metric]]
        );
    }
    return result;
}

async function computeYesterday(options) {
    return computeDay(yesterdayKey(options && options.now), options);
}

// Yesterday, and the day before it when that day has no rows at all.
//
// A tick the scheduler skipped leaves a hole in the trend. Looking back exactly one extra
// day closes that hole on the next run, and only that hole: a day that already has rows is
// left alone, so this is a catch-up and not a backfill. Two days is the whole lookback,
// deliberately: a gap older than that is a decision, not an accident.
async function computeYesterdayWithCatchUp(options) {
    const now = options && options.now ? new Date(options.now) : new Date();
    const result = await computeDay(yesterdayKey(now), options);
    const before = new Date(now.getTime());
    before.setDate(before.getDate() - 2);
    const key = dayKey(before);
    const existing = await read(key, options);
    if (existing.length > 0) return result;
    const filled = await computeDay(key, options);
    return Object.assign({}, result, { filled_day: filled.day, filled_metrics: filled.metrics });
}

async function read(day, options) {
    const db = (options && options.pool) || defaultPool;
    const [rows] = await db.query('SELECT day, metric, value, computed_at FROM daily_rollup WHERE day = ? ORDER BY metric', [day]);
    return rows.map((row) => ({ day: row.day, metric: row.metric, value: Number(row.value), computed_at: row.computed_at }));
}

module.exports = { METRICS, dayKey, yesterdayKey, countsFor, computeDay, computeYesterday, computeYesterdayWithCatchUp, read };
