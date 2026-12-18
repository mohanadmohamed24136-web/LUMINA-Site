// Pricing: the estimate a made-to-measure order carries, and the breakdown the
// customer is allowed to read.
//
// The estimate is computed once, when the order is placed, from the specification the
// customer approved: the material, the metres, the printing method, the quantity and
// the delivery charge. It is stored whole, so the actual cost can be compared against
// it months later without recomputing from today's prices.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const rules = require('../lib/pricing');
const { materialView } = require('./materials');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS order_estimates (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        order_item_id INT NOT NULL,
        state VARCHAR(24) NOT NULL DEFAULT 'price_on_request',
        reason VARCHAR(300) DEFAULT NULL,
        currency VARCHAR(8) NOT NULL DEFAULT 'EGP',
        customer_json JSON DEFAULT NULL,
        cost_json JSON DEFAULT NULL,
        assumptions_json JSON DEFAULT NULL,
        total DECIMAL(12,2) DEFAULT NULL,
        material_id INT DEFAULT NULL,
        material_name VARCHAR(160) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_item (order_item_id),
        INDEX idx_order (order_id)
    )`
];

async function ensureSchema(connection) {
    const report = { state: 'running', applied: [], present: [], failed: [] };
    for (const ddl of TABLES) {
        const name = (ddl.match(/CREATE TABLE IF NOT EXISTS\s+(\w+)/) || [])[1] || 'table';
        try {
            await connection.execute(ddl);
            report.present.push(name);
        } catch (err) {
            report.failed.push({ target: name, error: codeOf(err) });

            console.error('pricing: could not create ' + name + ': ' + err.message);
        }
    }
    report.state = report.failed.length === 0 ? 'done' : 'partial';
    lastReport = report;
    return report;
}

function ensureSchemaOnce() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            const connection = await pool.getConnection();
            try {
                return await ensureSchema(connection);
            } finally {
                connection.release();
            }
        })().catch((err) => {
            schemaPromise = null;
            lastReport = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
            throw err;
        });
    }
    return schemaPromise;
}

function schemaReport() {
    return lastReport;
}

function parseJson(value) {
    if (!value) return null;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch (err) {
        return null;
    }
}

// Everything the engine needs for one order item, read from what the order recorded:
// the material on the specification, the metres and printing the designer wrote, and
// the delivery the order was charged.
async function estimateForItem(connection, input) {
    const materialId = input && input.materialId ? Number(input.materialId) : null;
    let material = null;
    if (materialId) {
        try {
            const [rows] = await connection.execute('SELECT * FROM materials WHERE id = ? LIMIT 1', [materialId]);
            if (rows.length > 0) material = rows[0];
        } catch (err) {
            material = null;
        }
    }
    const estimate = rules.computeEstimate({
        material: material,
        metres: input && input.metres,
        printing: input && input.printing,
        quantity: input && input.quantity,
        designFee: input && input.designFee,
        delivery: input && input.delivery
    });
    estimate.material = material ? { id: material.id, name: material.name } : null;
    return estimate;
}

async function recordEstimate(connection, input) {
    const estimate = input && input.estimate ? input.estimate : rules.computeEstimate({});
    await connection.execute(
        'INSERT INTO order_estimates (order_id, order_item_id, state, reason, currency, customer_json, cost_json, assumptions_json, total, material_id, material_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE state = VALUES(state), reason = VALUES(reason), customer_json = VALUES(customer_json), cost_json = VALUES(cost_json), assumptions_json = VALUES(assumptions_json), total = VALUES(total)',
        [input.orderId, input.orderItemId, estimate.state, estimate.reason || null, estimate.currency || 'EGP',
            JSON.stringify(estimate.customer || null), JSON.stringify(estimate.cost || null), JSON.stringify(estimate.assumptions || []),
            estimate.state === 'estimated' ? estimate.customer.total : null,
            estimate.material ? estimate.material.id : null,
            estimate.material ? estimate.material.name : null]
    );
    return estimate;
}

router.get('/pricing/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try {
            report = await ensureSchemaOnce();
        } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({
        ready: report.state === 'done',
        state: report.state,
        present: report.present,
        failed: (report.failed || []).map((row) => ({ target: row.target, error: row.error }))
    });
});

// A preview for the designer and the admin, so the number can be checked before a
// piece is published. The customer breakdown is the same shape the order will carry.
router.get('/pricing/preview', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        if (req.user.role !== 'admin' && req.user.role !== 'designer') {
            return res.status(403).json({ error: 'Designer access required' });
        }
        connection = await pool.getConnection();
        const estimate = await estimateForItem(connection, {
            materialId: req.query.material_id,
            metres: req.query.metres,
            printing: req.query.printing,
            quantity: req.query.quantity,
            designFee: req.query.design_fee,
            delivery: req.query.delivery
        });
        res.json({
            estimate: req.user.role === 'admin' ? estimate : rules.customerView(estimate),
            customer: rules.customerView(estimate)
        });
    } catch (err) {
        console.error('Pricing preview error:', err.message);
        res.status(500).json({ error: 'Could not price this piece' });
    } finally {
        if (connection) connection.release();
    }
});

// The breakdown the customer reads on their own order. Supplier, designer cost and
// margin are not in this response at all.
router.get('/orders/:id/breakdown', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const orderId = parseInt(req.params.id, 10);
        if (!Number.isInteger(orderId) || orderId <= 0) return res.status(400).json({ error: 'An order id is required' });
        connection = await pool.getConnection();
        const [orders] = await connection.execute('SELECT id, order_id, user_email FROM orders WHERE id = ?', [orderId]);
        if (orders.length === 0) return res.status(404).json({ error: 'Order not found' });
        const isOwner = String(orders[0].user_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isOwner && req.user.role !== 'admin') return res.status(403).json({ error: 'That order belongs to somebody else.' });

        const [rows] = await connection.execute(
            'SELECT * FROM order_estimates WHERE order_id = ? ORDER BY order_item_id',
            [orderId]
        );
        const isAdmin = req.user.role === 'admin';
        res.json({
            order: { id: orders[0].id, order_id: orders[0].order_id },
            items: rows.map((row) => ({
                order_item_id: row.order_item_id,
                state: row.state,
                reason: row.reason,
                currency: row.currency,
                material: row.material_name ? { id: row.material_id, name: row.material_name } : null,
                customer: parseJson(row.customer_json),
                total: row.total === null ? null : Number(row.total),
                // The cost side belongs to the admin alone.
                cost: isAdmin ? parseJson(row.cost_json) : undefined,
                assumptions: isAdmin ? parseJson(row.assumptions_json) : undefined
            }))
        });
    } catch (err) {
        console.error('Read order breakdown error:', err.message);
        res.status(500).json({ error: 'Could not read the breakdown' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = {
    router,
    ensureSchemaOnce,
    schemaReport,
    estimateForItem,
    recordEstimate
};
