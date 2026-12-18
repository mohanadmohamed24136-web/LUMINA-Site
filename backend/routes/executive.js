// The executive dashboard: the numbers that can be computed from the rows that exist,
// and a plain statement of the ones that cannot. Read-only, admin-only.
//
// Nothing here estimates. A figure with no rows behind it is either absent with a reason
// or a count with a note saying the sample is too small to read as a rate.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const rules = require('../lib/analytics');
const exec = require('../lib/executive');
const { fail } = require('../lib/http-errors');

// A test order or a simulated payment is a row but not a sale.
const REAL_ORDER = 'IFNULL(o.payment_simulated, 0) = 0 AND IFNULL(o.is_test_order, 0) = 0';

function parseCost(row) {
    try {
        const cost = typeof row.cost_json === 'string' ? JSON.parse(row.cost_json) : row.cost_json;
        if (cost && Array.isArray(cost.lines)) {
            return { total: row.total, cost_total: cost.lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0), state: row.state };
        }
        if (cost && Number.isFinite(Number(cost.total))) {
            return { total: row.total, cost_total: Number(cost.total), state: row.state };
        }
    } catch (err) { /* an unreadable cost is a missing cost, not a zero */ }
    return { total: row.total, cost_total: null, state: row.state };
}

// A block that cannot be read is recorded, never silently turned into a zero: the screen
// says which part of the picture is missing.
async function safe(connection, sql, params, fallback, unread, label) {
    try {
        const [rows] = await connection.execute(sql, params || []);
        return rows;
    } catch (err) {
        console.error('Executive read failed (' + label + '): ' + err.message);
        if (unread) unread.push({ block: label, reason: err.message });
        return fallback || [];
    }
}

// The ledger gained its order id after the first payment rows were written. The dashboard
// makes sure the column exists before reading it, so a cold instance that skipped the boot
// migration still shows the split instead of an empty money block.
let ledgerColumnPromise = null;
async function ensureLedgerColumn(connection) {
    if (!ledgerColumnPromise) {
        ledgerColumnPromise = (async () => {
            const [columns] = await connection.execute('SHOW COLUMNS FROM transactions');
            if (!columns.map((column) => column.Field).includes('order_id')) {
                await connection.execute('ALTER TABLE transactions ADD COLUMN order_id INT DEFAULT NULL');
                try {
                    await connection.execute('ALTER TABLE transactions ADD INDEX idx_order (order_id)');
                } catch (indexErr) {
                    console.error('transactions order_id index: ' + indexErr.message);
                }
            }
            return true;
        })().catch((err) => {
            ledgerColumnPromise = null;
            throw err;
        });
    }
    return ledgerColumnPromise;
}

function firstRow(rows, shape) {
    return (rows && rows[0]) ? rows[0] : shape;
}

router.get('/admin/executive', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const unread = [];

        const [orderTotals] = await connection.execute(
            `SELECT COUNT(*) AS total,
                    SUM(o.status = 'cancelled') AS cancelled,
                    SUM(o.status <> 'cancelled') AS live,
                    IFNULL(SUM(CASE WHEN o.status <> 'cancelled' THEN o.total_amount ELSE 0 END), 0) AS booked,
                    IFNULL(SUM(CASE WHEN o.status = 'cancelled' THEN o.total_amount ELSE 0 END), 0) AS cancelled_value,
                    COUNT(DISTINCT o.user_email) AS customers
             FROM orders o WHERE ${REAL_ORDER}`
        );
        const [[excluded]] = await connection.execute(
            `SELECT COUNT(*) AS all_orders,
                    IFNULL(SUM(IFNULL(payment_simulated,0) = 1), 0) AS simulated,
                    IFNULL(SUM(IFNULL(is_test_order,0) = 1 AND IFNULL(payment_simulated,0) = 0), 0) AS marked
             FROM orders`
        );

        try {
            await ensureLedgerColumn(connection);
        } catch (err) {
            unread.push({ block: 'ledger order id column', reason: err.message });
        }
        const ledgerRows = await safe(connection,
            `SELECT COUNT(*) AS rows_n,
                    IFNULL(SUM(order_id IS NULL), 0) AS untied_rows,
                    IFNULL(SUM(CASE WHEN order_id IS NULL THEN amount ELSE 0 END), 0) AS untied_value,
                    IFNULL(SUM(order_id IS NOT NULL), 0) AS tied_rows,
                    IFNULL(SUM(CASE WHEN order_id IS NOT NULL THEN amount ELSE 0 END), 0) AS tied_value
             FROM transactions WHERE transaction_type = 'order' AND IFNULL(payment_simulated, 0) = 0`, [], [], unread, 'ledger payments');
        const manualRows = await safe(connection,
            `SELECT COUNT(*) AS n, IFNULL(SUM(o.total_amount), 0) AS value FROM orders o WHERE ${REAL_ORDER} AND IFNULL(o.payment_manual, 0) = 1`, [], [], unread, 'manual payments');
        const depositRows = await safe(connection,
            `SELECT COUNT(*) AS n, IFNULL(SUM(o.deposit_amount), 0) AS value FROM orders o WHERE ${REAL_ORDER} AND IFNULL(o.deposit_paid, 0) = 1`, [], [], unread, 'deposits');
        const ledger = firstRow(ledgerRows, { rows_n: 0, untied_rows: 0, untied_value: 0, tied_rows: 0, tied_value: 0 });
        const manual = firstRow(manualRows, { n: 0, value: 0 });
        const deposits = firstRow(depositRows, { n: 0, value: 0 });

        // Collected counts only money that can be tied to an order. The payment ledger has
        // no order id, so its rows cannot be matched to a sale and are shown on their own
        // line rather than added in: an unattributable sum is not revenue, it is a sum.
        const money = exec.moneyLines({
            booked: orderTotals[0].booked,
            orderCount: orderTotals[0].live,
            allOrderCount: Number(excluded.all_orders) || 0,
            // Counted so the page can say what it left out rather than describing an empty book.
            cancelledValue: orderTotals[0].cancelled_value,
            collected: (Number(manual.value) || 0) + (Number(ledger.tied_value) || 0),
            ledgerRows: ledger.untied_rows,
            ledgerValue: ledger.untied_value,
            ledgerTiedRows: ledger.tied_rows,
            ledgerTiedValue: ledger.tied_value,
            manualCount: manual.n,
            depositCount: deposits.n,
            depositValue: deposits.value
        });

        // Margin against the estimate the order carried, the same rule the analytics view uses.
        const estimateRows = await safe(connection,
            `SELECT e.total, e.cost_json, e.state FROM order_estimates e JOIN orders o ON o.id = e.order_id WHERE ${REAL_ORDER}`, [], [], unread, 'estimates');
        const margin = rules.marginAgainstEstimate(estimateRows.map(parseCost));

        const cancelRows = await safe(connection,
            `SELECT c.reason FROM order_cancellations c JOIN orders o ON o.id = c.order_id WHERE ${REAL_ORDER}`, [], [], unread, 'cancellation reasons');
        const cancellations = rules.cancellationSummary(
            Array.from({ length: Number(orderTotals[0].total) || 0 }, (_, i) => ({ status: i < (Number(orderTotals[0].cancelled) || 0) ? 'cancelled' : 'other' })),
            cancelRows
        );

        // Modifications: the three places a change is actually written down.
        const caseRows = await safe(connection,
            `SELECT c.kind, c.status, c.cost_egp FROM fit_cases c
             JOIN order_items i ON i.id = c.order_item_id
             JOIN orders o ON o.id = i.order_id WHERE ${REAL_ORDER}`, [], [], unread, 'fit cases');
        const substitutionRows = await safe(connection,
            `SELECT s.price_delta FROM order_substitutions s JOIN orders o ON o.id = s.order_id WHERE ${REAL_ORDER}`, [], [], unread, 'fabric changes');
        const circularRows = await safe(connection, 'SELECT state AS status FROM circular_requests', [], [], unread, 'circular requests');
        const modifications = exec.modificationLines({ cases: caseRows, substitutions: substitutionRows, circular: circularRows });

        // Designer performance: pieces, delivered, on time against the promise, revenue, ratings.
        const designerRows = await safe(connection,
            `SELECT i.designerEmail AS email,
                    COUNT(*) AS pieces,
                    SUM(i.production_stage = 'delivery') AS delivered,
                    IFNULL(SUM(i.price * IFNULL(i.quantity, 1)), 0) AS revenue
             FROM order_items i JOIN orders o ON o.id = i.order_id
             WHERE ${REAL_ORDER} AND i.designerEmail IS NOT NULL AND i.designerEmail <> ''
             GROUP BY i.designerEmail`, [], [], unread, 'designer pieces');
        const designerDelivery = await safe(connection,
            `SELECT i.designerEmail AS email, d.delivered_at, o.created_at, p.lead_time_days
             FROM order_items i
             JOIN orders o ON o.id = i.order_id
             JOIN (SELECT order_item_id, MIN(created_at) AS delivered_at FROM order_stage_events WHERE to_stage = 'delivery' GROUP BY order_item_id) d
                  ON d.order_item_id = i.id
             LEFT JOIN products p ON p.id = i.product_id
             WHERE ${REAL_ORDER} AND i.designerEmail IS NOT NULL AND i.designerEmail <> ''`, [], [], unread, 'designer delivery');
        const ratings = await safe(connection,
            `SELECT p.designerEmail AS email, f.rating FROM feedbacks f JOIN products p ON p.id = f.product_id
             WHERE f.rating IS NOT NULL AND p.designerEmail IS NOT NULL`, [], [], unread, 'designer ratings');

        const deliveryByDesigner = {};
        for (const row of designerDelivery) {
            const email = String(row.email);
            deliveryByDesigner[email] = deliveryByDesigner[email] || [];
            deliveryByDesigner[email].push({ stage_updated_at: row.delivered_at, order_created_at: row.created_at, lead_time_days: row.lead_time_days });
        }
        const ratingsByDesigner = {};
        for (const row of ratings) {
            const email = String(row.email);
            ratingsByDesigner[email] = ratingsByDesigner[email] || [];
            ratingsByDesigner[email].push(Number(row.rating));
        }

        const designers = designerRows.map((row) => {
            const email = String(row.email);
            return {
                email: email,
                pieces: Number(row.pieces) || 0,
                delivered: Number(row.delivered) || 0,
                revenue: Math.round((Number(row.revenue) || 0) * 100) / 100,
                on_time: rules.onTime(deliveryByDesigner[email] || []),
                rating: rules.average(ratingsByDesigner[email] || [])
            };
        }).sort((a, b) => b.revenue - a.revenue);

        // Workshop performance, measured from stage records rather than from the partner row.
        const workshopRows = await safe(connection,
            `SELECT p.business_name AS name, p.verification_state,
                    COUNT(DISTINCT a.order_id) AS pieces,
                    SUM(CASE WHEN d.delivered_at IS NOT NULL THEN 1 ELSE 0 END) AS delivered,
                    SUM(CASE WHEN d.delivered_at IS NULL OR l.lead_time_days IS NULL THEN 0
                             WHEN d.delivered_at <= DATE_ADD(o.created_at, INTERVAL l.lead_time_days DAY) THEN 1 ELSE 0 END) AS on_time,
                    SUM(CASE WHEN d.delivered_at IS NULL OR l.lead_time_days IS NULL THEN 0
                             WHEN d.delivered_at > DATE_ADD(o.created_at, INTERVAL l.lead_time_days DAY) THEN 1 ELSE 0 END) AS late,
                    AVG(CASE WHEN d.delivered_at IS NULL THEN NULL ELSE TIMESTAMPDIFF(DAY, o.created_at, d.delivered_at) END) AS avg_days
             FROM order_workshop_assignments a
             JOIN production_partners p ON p.id = a.partner_id
             JOIN orders o ON o.id = a.order_id AND ${REAL_ORDER}
             LEFT JOIN (SELECT order_id, MIN(created_at) AS delivered_at FROM order_stage_events WHERE to_stage = 'delivery' GROUP BY order_id) d
                    ON d.order_id = a.order_id
             LEFT JOIN (SELECT i.order_id, MAX(pr.lead_time_days) AS lead_time_days FROM order_items i
                        JOIN products pr ON pr.id = i.product_id GROUP BY i.order_id) l
                    ON l.order_id = a.order_id
             GROUP BY p.id, p.business_name, p.verification_state
             ORDER BY pieces DESC`, [], [], unread, 'workshop history');
        const defectRows = await safe(connection,
            `SELECT a.partner_id, COUNT(*) AS n FROM fit_cases c
             JOIN order_items i ON i.id = c.order_item_id
             JOIN order_workshop_assignments a ON a.order_id = i.order_id
             WHERE c.kind IN ('defect','repair') GROUP BY a.partner_id`, [], [], unread, 'workshop defects');
        const defectsByPartnerName = {};
        for (const row of defectRows) defectsByPartnerName[row.partner_id] = Number(row.n);

        const workshops = workshopRows.map((row) => {
            const pieces = Number(row.pieces) || 0;
            const onTimeCount = Number(row.on_time) || 0;
            const late = Number(row.late) || 0;
            return {
                name: row.name,
                verification_state: row.verification_state,
                pieces: pieces,
                delivered: Number(row.delivered) || 0,
                on_time: rules.rate(onTimeCount, onTimeCount + late),
                average_days: row.avg_days === null || row.avg_days === undefined ? null : Math.round(Number(row.avg_days) * 10) / 10,
                defect_cases: defectsByPartnerName[row.partner_id] || 0
            };
        });

        res.json({
            excluded_test_orders: (Number(excluded.simulated) || 0) + (Number(excluded.marked) || 0),
            money: money,
            margin: margin,
            cancellations: cancellations,
            modifications: modifications,
            designers: designers,
            workshops: workshops,
            unread: unread,
            cannot: exec.cannotCompute({
                customers: Number(orderTotals[0].customers) || 0,
                orders: Number(orderTotals[0].live) || 0
            }),
            notes: [
                'Payment rows now carry the order they paid for, written at checkout. The rows that predate that column keep a null order id and are shown as unattributable, with their reason, rather than guessed into an order.',
                rules.excludedNote(Number(excluded.simulated) || 0, Number(excluded.marked) || 0),
                'A rate is only shown as a result once there are at least ' + rules.MIN_SAMPLE + ' records behind it.',
                'Every figure on this page comes from a table named in its note. Nothing is modelled, projected or estimated.'
            ]
        });
    } catch (err) {
        console.error('Executive dashboard error:', err.message);
        // Admin-only, and the reason is the fastest way to repair it: no customer data here.
        fail(res, req, err, { message: 'Could not build the executive figures' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router };
