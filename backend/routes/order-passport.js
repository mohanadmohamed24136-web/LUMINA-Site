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
const { codeOf } = require('../lib/http-errors');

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
    `CREATE TABLE IF NOT EXISTS order_cancel_requests (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        user_email VARCHAR(255) NOT NULL,
        reason VARCHAR(500) NOT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        decided_by VARCHAR(255) DEFAULT NULL,
        decided_at DATETIME DEFAULT NULL,
        decision_note VARCHAR(500) DEFAULT NULL,
        INDEX idx_order (order_id, status)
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
            report.failed.push({ target: name, error: codeOf(err) });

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
                    report.failed.push({ target: 'order_agreements.' + name, error: codeOf(err) });

                    console.error('order-passport: could not add ' + name + ': ' + err.message);
                }
            }
        } catch (err) {
            report.failed.push({ target: 'order_agreements', error: codeOf(err) });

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

// Readiness probe: runs the check if this process has not, and reports what each
// statement did. The messages are the database's own words about this module's
// tables, which is the only way to read a failed boot without platform logs.
router.get('/order-passport/ready', async (req, res) => {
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

// A customer asking to cancel. It is a request, not a status change: the admin
// decides, and the order only becomes cancelled when they confirm.
router.post('/orders/:id/cancel-request', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const orderId = parseInt(req.params.id, 10);
        const reason = String((req.body && req.body.reason) || '').trim();
        if (!Number.isInteger(orderId) || orderId <= 0) return res.status(400).json({ error: 'An order id is required', code: 'passport_order_id_required' });
        if (reason.length < 3) return res.status(400).json({ error: 'Say why you would like to cancel, in a few words.', code: 'passport_cancel_reason_required' });
        if (reason.length > 500) return res.status(400).json({ error: 'Keep the reason under 500 characters.', code: 'passport_cancel_reason_too_long' });

        connection = await pool.getConnection();
        const [orders] = await connection.execute('SELECT id, user_email, status FROM orders WHERE id = ?', [orderId]);
        if (orders.length === 0) return res.status(404).json({ error: 'Order not found', code: 'passport_order_not_found' });
        const order = orders[0];
        if (String(order.user_email || '').toLowerCase() !== String(req.user.email || '').toLowerCase()) {
            return res.status(403).json({ error: 'That order belongs to somebody else.', code: 'passport_order_not_yours' });
        }
        if (order.status === 'cancelled') return res.status(409).json({ error: 'This order is already cancelled.', code: 'passport_already_cancelled' });
        if (order.status === 'delivered') return res.status(409).json({ error: 'A delivered order cannot be cancelled here. Message us and we will sort it out.', code: 'passport_delivered_cannot_cancel' });

        const [pending] = await connection.execute(
            "SELECT id FROM order_cancel_requests WHERE order_id = ? AND status = 'pending' LIMIT 1",
            [orderId]
        );
        if (pending.length > 0) {
            return res.status(409).json({ error: 'You have already asked to cancel this order. We are looking at it.', code: 'passport_cancel_already_requested' });
        }

        await connection.execute(
            'INSERT INTO order_cancel_requests (order_id, user_email, reason, status) VALUES (?, ?, ?, ?)',
            [orderId, req.user.email, reason, 'pending']
        );
        try {
            await recordStageEvent(connection, {
                orderId: orderId,
                from: order.status,
                to: order.status,
                actorEmail: req.user.email,
                actorRole: 'customer',
                note: 'Asked to cancel: ' + reason
            });
        } catch (eventErr) {
            console.error('Could not record the cancellation request on the timeline:', eventErr.message);
        }
        res.status(201).json({ success: true, state: 'pending' });
    } catch (err) {
        console.error('Cancel request error:', err.message);
        res.status(500).json({ error: 'Could not send the request', code: 'passport_cancel_request_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// The admin's queue of requests, newest first.
router.get('/admin/cancel-requests', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required', code: 'passport_admin_required' });
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            "SELECT r.*, o.order_id AS order_code, o.status AS order_status, o.total_amount FROM order_cancel_requests r LEFT JOIN orders o ON o.id = r.order_id WHERE r.status = 'pending' ORDER BY r.created_at ASC LIMIT 100"
        );
        res.json({ requests: rows.map((row) => ({
            id: row.id,
            order_id: row.order_id,
            order_code: row.order_code,
            order_status: row.order_status,
            total_amount: row.total_amount === null ? null : Number(row.total_amount),
            user_email: row.user_email,
            reason: row.reason,
            created_at: row.created_at
        })), count: rows.length });
    } catch (err) {
        console.error('Read cancel requests error:', err.message);
        res.status(500).json({ error: 'Could not read the requests', code: 'passport_requests_read_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// The admin confirms or declines. Confirming runs the same cancellation the console
// already does, and the record names the customer as the party who asked.
router.post('/admin/cancel-requests/:id/decide', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required', code: 'passport_admin_required' });
        const requestId = parseInt(req.params.id, 10);
        const decision = String((req.body && req.body.decision) || '').toLowerCase();
        const note = String((req.body && req.body.note) || '').trim().slice(0, 500);
        if (!Number.isInteger(requestId) || requestId <= 0) return res.status(400).json({ error: 'A request id is required', code: 'passport_request_id_required' });
        if (!['approve', 'decline'].includes(decision)) return res.status(400).json({ error: 'Decision must be approve or decline', code: 'passport_decision_invalid' });

        connection = await pool.getConnection();
        const [requests] = await connection.execute('SELECT * FROM order_cancel_requests WHERE id = ?', [requestId]);
        if (requests.length === 0) return res.status(404).json({ error: 'Request not found', code: 'passport_request_not_found' });
        const request = requests[0];
        if (request.status !== 'pending') return res.status(409).json({ error: 'That request was already decided.', code: 'passport_request_already_decided' });

        if (decision === 'decline') {
            await connection.execute(
                "UPDATE order_cancel_requests SET status = 'declined', decided_by = ?, decided_at = NOW(), decision_note = ? WHERE id = ?",
                [req.user.email, note || null, requestId]
            );
            return res.json({ success: true, status: 'declined' });
        }

        await connection.beginTransaction();
        const [orders] = await connection.execute('SELECT id, status FROM orders WHERE id = ? FOR UPDATE', [request.order_id]);
        if (orders.length === 0) {
            await connection.rollback();
            return res.status(404).json({ error: 'Order not found', code: 'passport_order_not_found' });
        }
        const order = orders[0];
        const previousStatus = order.status;
        if (previousStatus !== 'cancelled') {
            await connection.execute('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', order.id]);
            const [items] = await connection.execute('SELECT product_id, quantity FROM order_items WHERE order_id = ?', [order.id]);
            for (const item of items) {
                if (!item.product_id) continue;
                await connection.execute(
                    'UPDATE products SET quantity = quantity + ?, isSold = 0 WHERE id = ?',
                    [item.quantity || 1, item.product_id]
                );
            }
            try {
                await recordStageEvent(connection, {
                    orderId: order.id,
                    from: previousStatus,
                    to: 'cancelled',
                    actorEmail: req.user.email,
                    actorRole: 'admin',
                    note: 'Cancellation confirmed at the customer request: ' + request.reason
                });
                const stage = await stageAtCancel(connection, order.id, previousStatus);
                await recordCancellation(connection, {
                    orderId: order.id,
                    requestedBy: request.user_email,
                    requestedByRole: 'customer',
                    reason: request.reason,
                    stage: stage
                });
            } catch (recordErr) {
                console.error('Could not record the cancellation on the passport:', recordErr.message);
            }
        }
        await connection.execute(
            "UPDATE order_cancel_requests SET status = 'approved', decided_by = ?, decided_at = NOW(), decision_note = ? WHERE id = ?",
            [req.user.email, note || null, requestId]
        );
        await connection.commit();
        res.json({ success: true, status: 'approved' });
    } catch (err) {
        if (connection) await connection.rollback().catch(() => {});
        console.error('Decide cancel request error:', err.message);
        res.status(500).json({ error: 'Could not decide the request', code: 'passport_decision_failed' });
    } finally {
        if (connection) connection.release();
    }
});

/* ---------- the read ---------- */

// One order's passport. The customer who placed it, or an admin, can read it.
router.get('/orders/:id/passport', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const orderId = parseInt(req.params.id, 10);
        if (!Number.isInteger(orderId) || orderId <= 0) return res.status(400).json({ error: 'An order id is required', code: 'passport_order_id_required' });

        connection = await pool.getConnection();
        const [orders] = await connection.execute(
            'SELECT id, order_id, user_email, status, total_amount, created_at FROM orders WHERE id = ?',
            [orderId]
        );
        if (orders.length === 0) return res.status(404).json({ error: 'Order not found', code: 'passport_order_not_found' });
        const order = orders[0];
        const isOwner = String(order.user_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isOwner && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'That order belongs to somebody else.', code: 'passport_order_not_yours' });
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
        const [requests] = await connection.execute(
            'SELECT * FROM order_cancel_requests WHERE order_id = ? ORDER BY created_at DESC, id DESC LIMIT 1',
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
            cancellation: cancellations[0] || null,
            // The customer's own reading of the same record: who moved it becomes
            // "you" or "LUMINA", and the open request is theirs to see.
            viewer: req.user.role === 'admin' ? 'admin' : 'customer',
            ownerEmail: order.user_email,
            customer: {
                stages: events.map((row) => ({
                    at: row.created_at,
                    label: rules.stageLabel(row.to_stage || row.from_stage),
                    from_label: rules.stageLabel(row.from_stage),
                    to_label: rules.stageLabel(row.to_stage),
                    by: String(row.actor_email || '').toLowerCase() === String(req.user.email || '').toLowerCase() ? 'you' : 'lum'
                })),
                cancel_request: requests[0]
                    ? { status: requests[0].status, reason: requests[0].reason, created_at: requests[0].created_at, decision_note: requests[0].decision_note || null }
                    : null
            }
        }));
    } catch (err) {
        console.error('Read order passport error:', err.message);
        res.status(500).json({ error: 'Could not read the order passport', code: 'passport_read_failed' });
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
