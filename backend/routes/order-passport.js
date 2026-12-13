// Order passport: the tables, the writers the rest of the API calls, and the one
// read that shows an order's agreement, its stage history and its cancellation.
//
// Shape follows the measurements and design-spec modules: its own router mounted at
// /api, tables created on boot, a readiness probe, additive columns only.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const rules = require('../lib/order-passport');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const COLUMNS = [
    ['material_id', 'INT DEFAULT NULL'],
    ['material_name', 'VARCHAR(160) DEFAULT NULL']
];

const TABLES = [
    `CREATE TABLE IF NOT EXISTS order_agreements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        order_item_id INT NOT NULL,
        product_id INT DEFAULT NULL,
        design_name VARCHAR(255) NOT NULL DEFAULT '',
        designer_email VARCHAR(255) DEFAULT NULL,
        product_type VARCHAR(32) NOT NULL DEFAULT 'stock',
        design_spec_id INT DEFAULT NULL,
        design_spec_version INT DEFAULT NULL,
        measurement_profile_id INT DEFAULT NULL,
        measurement_version INT DEFAULT NULL,
        unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
        quantity INT NOT NULL DEFAULT 1,
        agreed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_item (order_item_id),
        INDEX idx_order (order_id)
    )`,
    `CREATE TABLE IF NOT EXISTS order_stage_events (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        order_item_id INT DEFAULT NULL,
        scope VARCHAR(8) NOT NULL DEFAULT 'order',
        from_stage VARCHAR(32) DEFAULT NULL,
        to_stage VARCHAR(32) DEFAULT NULL,
        actor_email VARCHAR(255) DEFAULT NULL,
        actor_role VARCHAR(32) DEFAULT NULL,
        note VARCHAR(500) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_order (order_id, created_at)
    )`,
    `CREATE TABLE IF NOT EXISTS order_cancellations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        requested_by VARCHAR(255) NOT NULL,
        requested_by_role VARCHAR(32) NOT NULL DEFAULT 'admin',
        reason VARCHAR(500) NOT NULL,
        stage_at_cancel VARCHAR(32) NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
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
            report.failed.push({ target: name, error: err.message });
            console.error('order-passport: could not create ' + name + ': ' + err.message);
        }
    }
    // Which fabric the order was agreed on. Added after the table exists, so a
    // deployment that has not run this guard still records agreements.
    if (report.failed.length === 0) {
        try {
            const [columns] = await connection.execute('SHOW COLUMNS FROM `order_agreements`');
            const present = columns.map((row) => row.Field);
            for (const [name, definition] of COLUMNS) {
                if (present.includes(name)) continue;
                try {
                    await connection.execute('ALTER TABLE `order_agreements` ADD COLUMN `' + name + '` ' + definition);
                    report.applied.push('order_agreements.' + name);
                } catch (err) {
                    report.failed.push({ target: 'order_agreements.' + name, error: err.message });
                    console.error('order-passport: could not add ' + name + ': ' + err.message);
                }
            }
        } catch (err) {
            report.failed.push({ target: 'order_agreements', error: err.message });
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
            lastReport = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: err.message }] };
            throw err;
        });
    }
    return schemaPromise;
}

function schemaReport() {
    return lastReport;
}

// Readiness probe: runs the check if this process has not, and reports what each
// statement did. The messages are the database's own words about this module's
// tables, which is the only way to read a failed boot without platform logs.
router.get('/order-passport/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try {
            report = await ensureSchemaOnce();
        } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: err.message }] };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({
        ready: report.state === 'done',
        state: report.state,
        present: report.present,
        failed: (report.failed || []).map((row) => ({ target: row.target, error: row.error }))
    });
});

/* ---------- writers, called from the order and admin routes ---------- */

// Called once per item inside the order transaction, after the item row exists.
async function recordAgreement(connection, input) {
    const row = rules.buildAgreement(input);
    // The fabric by name, so the record still reads correctly if the library entry is
    // renamed or retired later.
    let materialId = input && input.materialId ? Number(input.materialId) : null;
    let materialName = null;
    if (materialId) {
        try {
            const [materials] = await connection.execute('SELECT name FROM materials WHERE id = ? LIMIT 1', [materialId]);
            if (materials.length > 0) materialName = materials[0].name;
            else materialId = null;
        } catch (err) {
            materialId = null;
        }
    }
    await connection.execute(
        'INSERT INTO order_agreements (order_id, order_item_id, product_id, design_name, designer_email, product_type, design_spec_id, design_spec_version, measurement_profile_id, measurement_version, unit_price, quantity, agreed_at, material_id, material_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?) ON DUPLICATE KEY UPDATE design_spec_version = VALUES(design_spec_version), measurement_version = VALUES(measurement_version), material_id = VALUES(material_id), material_name = VALUES(material_name)',
        [row.order_id, row.order_item_id, row.product_id, row.design_name, row.designer_email, row.product_type,
            row.design_spec_id, row.design_spec_version, row.measurement_profile_id, row.measurement_version,
            row.unit_price, row.quantity, materialId, materialName]
    );
    row.material_id = materialId;
    row.material_name = materialName;
    return row;
}

async function recordStageEvent(connection, input) {
    const row = rules.buildStageEvent(input);
    await connection.execute(
        'INSERT INTO order_stage_events (order_id, order_item_id, scope, from_stage, to_stage, actor_email, actor_role, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [row.order_id, row.order_item_id, row.scope, row.from_stage, row.to_stage, row.actor_email, row.actor_role, row.note]
    );
    return row;
}

async function recordCancellation(connection, input) {
    const row = rules.buildCancellation(input);
    await connection.execute(
        'INSERT INTO order_cancellations (order_id, requested_by, requested_by_role, reason, stage_at_cancel) VALUES (?, ?, ?, ?, ?)',
        [row.order_id, row.requested_by, row.requested_by_role, row.reason, row.stage_at_cancel]
    );
    return row;
}

// Where the order actually was: the order's own status, plus the furthest stage any
// of its pieces had reached. That is the stage a cancellation happened at.
async function stageAtCancel(connection, orderId, status) {
    const [items] = await connection.execute(
        'SELECT production_stage FROM order_items WHERE order_id = ?',
        [orderId]
    );
    const order = ['in_production', 'quality_check', 'delivery'];
    let furthest = null;
    for (const item of items) {
        const stage = item.production_stage;
        if (stage && order.indexOf(stage) > order.indexOf(furthest)) furthest = stage;
    }
    return furthest || status || 'pending';
}

/* ---------- the read ---------- */

// One order's passport. The customer who placed it, or an admin, can read it.
router.get('/orders/:id/passport', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const orderId = parseInt(req.params.id, 10);
        if (!Number.isInteger(orderId) || orderId <= 0) return res.status(400).json({ error: 'An order id is required' });

        connection = await pool.getConnection();
        const [orders] = await connection.execute(
            'SELECT id, order_id, user_email, status, total_amount, created_at FROM orders WHERE id = ?',
            [orderId]
        );
        if (orders.length === 0) return res.status(404).json({ error: 'Order not found' });
        const order = orders[0];
        const isOwner = String(order.user_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isOwner && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'That order belongs to somebody else.' });
        }

        const [agreements] = await connection.execute(
            'SELECT * FROM order_agreements WHERE order_id = ? ORDER BY order_item_id',
            [orderId]
        );
        const [events] = await connection.execute(
            'SELECT * FROM order_stage_events WHERE order_id = ? ORDER BY created_at ASC, id ASC LIMIT 200',
            [orderId]
        );
        const [cancellations] = await connection.execute(
            'SELECT * FROM order_cancellations WHERE order_id = ? ORDER BY created_at DESC, id DESC LIMIT 1',
            [orderId]
        );

        res.json(rules.passportView({
            order: {
                id: order.id,
                order_id: order.order_id,
                status: order.status,
                status_label: rules.stageLabel(order.status),
                total_amount: Number(order.total_amount) || 0,
                placed_at: order.created_at
            },
            agreements: agreements,
            events: events,
            cancellation: cancellations[0] || null
        }));
    } catch (err) {
        console.error('Read order passport error:', err.message);
        res.status(500).json({ error: 'Could not read the order passport' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = {
    router,
    ensureSchemaOnce,
    schemaReport,
    recordAgreement,
    recordStageEvent,
    recordCancellation,
    stageAtCancel
};
