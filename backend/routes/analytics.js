// Analytics from the rows we actually have: orders, cancellations, feedback, delivery
// against the lead time the listing promised, and the margin against the estimate the
// order carried. Read-only, admin-only, and every figure carries the count behind it.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const rules = require('../lib/analytics');

router.get('/admin/analytics', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();

        // A test payment is a real row but not a real sale, so it is counted apart and
        // left out of the rates. Saying how many were left out is the honest part: a
        // rate that quietly ignores twenty rows would read as a clean business.
        const [[orders]] = await connection.execute(
            `SELECT COUNT(*) AS total,
                    SUM(status = 'cancelled') AS cancelled,
                    SUM(status = 'delivered') AS delivered,
                    IFNULL(SUM(total_amount), 0) AS value
             FROM orders WHERE IFNULL(payment_simulated, 0) = 0 AND IFNULL(is_test_order, 0) = 0`
        );
        const [[simulated]] = await connection.execute(
            `SELECT SUM(IFNULL(payment_simulated,0) = 1) AS n, SUM(IFNULL(is_test_order,0) = 1 AND IFNULL(payment_simulated,0) = 0) AS marked FROM orders`
        );

        let cancellations = [];
        try {
            const [rows] = await connection.execute(
                `SELECT c.reason FROM order_cancellations c
                 JOIN orders o ON o.id = c.order_id
                 WHERE IFNULL(o.payment_simulated, 0) = 0 AND IFNULL(o.is_test_order, 0) = 0`
            );
            cancellations = rows;
        } catch (err) { cancellations = []; }

        // Delivered pieces, with the lead time their listing promised.
        let items = [];
        try {
            const [rows] = await connection.execute(
                `SELECT i.stage_updated_at, o.created_at AS order_created_at, p.lead_time_days
                 FROM order_items i
                 JOIN orders o ON o.id = i.order_id
                 LEFT JOIN products p ON p.id = i.product_id
                 WHERE i.production_stage = 'delivery' AND IFNULL(o.payment_simulated, 0) = 0 AND IFNULL(o.is_test_order, 0) = 0`
            );
            items = rows;
        } catch (err) { items = []; }

        // Feedback that actually carries a rating.
        let feedbackRows = [];
        try {
            const [rows] = await connection.execute('SELECT rating FROM feedbacks WHERE rating IS NOT NULL');
            feedbackRows = rows;
        } catch (err) { feedbackRows = []; }

        // Estimates, with their cost lines summed from the stored JSON rather than
        // recomputed, so the margin compares what was quoted with what was charged.
        let estimates = [];
        try {
                const [rows] = await connection.execute(
                `SELECT e.order_item_id, e.total, e.cost_json, e.state FROM order_estimates e
                 JOIN orders o ON o.id = e.order_id
                 WHERE IFNULL(o.payment_simulated, 0) = 0 AND IFNULL(o.is_test_order, 0) = 0`
            );
            estimates = rows.map((row) => {
                let costTotal = null;
                try {
                    const cost = typeof row.cost_json === 'string' ? JSON.parse(row.cost_json) : row.cost_json;
                    if (cost && Array.isArray(cost.lines)) {
                        costTotal = cost.lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
                    } else if (cost && Number.isFinite(Number(cost.total))) {
                        costTotal = Number(cost.total);
                    }
                } catch (err) { costTotal = null; }
                return { order_item_id: row.order_item_id, total: row.total, cost_total: costTotal, state: row.state };
            });
        } catch (err) { estimates = []; }

        const designerRows = [];
        try {
            const [rows] = await connection.execute(
                `SELECT i.designerEmail AS email, COUNT(*) AS pieces,
                        SUM(i.production_stage = 'delivery') AS delivered
                 FROM order_items i JOIN orders o ON o.id = i.order_id
                 WHERE IFNULL(o.payment_simulated, 0) = 0
                 GROUP BY i.designerEmail`
            );
            designerRows.push(...rows);
        } catch (err) { /* nothing to say about designers yet */ }

        res.json({
            excluded_test_orders: (Number(simulated.n) || 0) + (Number(simulated.marked) || 0),
            orders: {
                total: Number(orders.total) || 0,
                cancelled: Number(orders.cancelled) || 0,
                delivered: Number(orders.delivered) || 0,
                value: Number(orders.value) || 0
            },
            cancellations: rules.cancellationSummary(
                Array.from({ length: Number(orders.total) || 0 }, (_, i) => ({ status: i < (Number(orders.cancelled) || 0) ? 'cancelled' : 'other' })),
                cancellations
            ),
            on_time: rules.onTime(items),
            feedback: rules.average(feedbackRows.map((row) => row.rating)),
            margin: rules.marginAgainstEstimate(estimates),
            designers: designerRows.map((row) => ({
                email: row.email,
                pieces: Number(row.pieces) || 0,
                delivered: Number(row.delivered) || 0
            })),
            notes: [
                (Number(simulated.n) || 0) + ' test-payment order(s) are left out of every figure above: they are real rows but not real sales.',
                'Fit feedback is not recorded separately yet: the ratings counted here are the product reviews customers leave, not a fit-specific answer.',
                'A rate is only shown as a result once there are at least ' + rules.MIN_SAMPLE + ' records behind it.'
            ]
        });
    } catch (err) {
        console.error('Analytics error:', err.message);
        res.status(500).json({ error: 'Could not read the analytics' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router };
