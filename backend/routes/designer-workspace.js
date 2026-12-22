// Designer workspace: the numbers a designer needs to run their own work, and the
// capacity setting that stops them taking more than they can make.
//
// Shape follows the other modules here: its own router, a table created on boot,
// a readiness probe, and additive columns only. The workspace read is the designer's
// own; an administrator may read a named designer's workspace, because that is what
// oversight means and because there is no way to sign in as somebody else.

const express = require('express');
const commissionRoutes = require('./commission');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const rules = require('../lib/designer-workspace');
const realSales = require('../lib/real-sales');
const { pieceName } = require('../lib/piece-name');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS designer_capacity (
        designer_email VARCHAR(255) NOT NULL PRIMARY KEY,
        max_active_pieces INT DEFAULT NULL,
        paused TINYINT(1) NOT NULL DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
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

            console.error('designer-workspace: could not create ' + name + ': ' + err.message);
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

router.get('/designer-workspace/ready', async (req, res) => {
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

/* ---------- the pieces a designer is responsible for ---------- */

// One row per piece, with the order it belongs to and the lead time the listing
// promised. The lead time is read from the listing, so a piece ordered before the
// column existed reports no promise rather than an invented date.
async function piecesFor(connection, designerEmail) {
    const [rows] = await connection.execute(
        `SELECT i.id AS order_item_id, i.order_id, i.product_name, i.price, i.quantity, i.making_cost,
                i.production_stage, o.order_id AS order_code, o.status AS order_status,
                o.created_at AS order_created_at, p.lead_time_days,
                o.is_test_order, o.payment_simulated, o.payment_method
         FROM order_items i
         JOIN orders o ON o.id = i.order_id
         LEFT JOIN products p ON p.id = i.product_id
         WHERE i.designerEmail = ? AND ${realSales.realOrderSql('o')}
         ORDER BY o.created_at DESC, i.id DESC
         LIMIT 500`,
        [designerEmail]
    );
    // The name only: an old row may carry the customer's address after it.
    return rows.map((row) => Object.assign({}, row, { product_name: pieceName(row.product_name) }));
}

async function capacityFor(connection, designerEmail) {
    const [rows] = await connection.execute(
        'SELECT max_active_pieces, paused FROM designer_capacity WHERE designer_email = ? LIMIT 1',
        [designerEmail]
    );
    if (rows.length === 0) return { max_active_pieces: null, paused: 0 };
    return { max_active_pieces: rows[0].max_active_pieces, paused: Number(rows[0].paused) || 0 };
}

// Called from the order route, inside its transaction, before anything is written.
// Returns the sentence to refuse with, or null to let the order through. A studio
// with no limit and no pause is never in the way, which is the state every designer
// starts in.
async function capacityBlockReason(connection, designerEmail, requestedPieces) {
    if (!designerEmail) return null;
    let capacity;
    try {
        capacity = await capacityFor(connection, designerEmail);
    } catch (err) {
        // A deployment that has not created the table yet must not stop orders.
        console.error('designer-workspace: capacity unreadable, letting the order through: ' + err.message);
        return null;
    }
    if (Number(capacity.paused) === 1) return rules.capacityMessage(await studioName(connection, designerEmail), capacity);
    const limit = capacity.max_active_pieces === null || capacity.max_active_pieces === undefined
        ? null
        : Number(capacity.max_active_pieces);
    if (limit === null) return null;
    const items = await piecesFor(connection, designerEmail);
    const inProgress = items.filter((item) => {
        const state = rules.pieceState(item);
        return state === 'new' || state === 'making';
    }).length;
    if (inProgress + (Number(requestedPieces) || 0) > limit) {
        return rules.capacityMessage(await studioName(connection, designerEmail), capacity);
    }
    return null;
}

async function studioName(connection, designerEmail) {
    try {
        const [rows] = await connection.execute('SELECT username FROM users WHERE email = ? LIMIT 1', [designerEmail]);
        return rows.length > 0 ? rows[0].username : null;
    } catch (err) {
        return null;
    }
}

/* ---------- routes ---------- */

// Who the caller may look at: themselves, or any designer if they are an admin.
function targetDesigner(req, res) {
    const asked = String(req.query.designer || '').trim();
    const isAdmin = req.user && req.user.role === 'admin';
    if (!asked || asked.toLowerCase() === String(req.user.email || '').toLowerCase()) {
        if (req.user.role !== 'designer' && !isAdmin) {
            res.status(403).json({ error: 'The workspace is for designers' });
            return null;
        }
        return req.user.email;
    }
    if (!isAdmin) {
        res.status(403).json({ error: 'That studio belongs to somebody else.' });
        return null;
    }
    return asked;
}

router.get('/designer/workspace', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        // The making cost column arrives with the commission routes; the workspace
        // reads it, so it makes sure it exists before selecting it.
        await commissionRoutes.ensureColumn();
        const designerEmail = targetDesigner(req, res);
        if (!designerEmail) return;
        connection = await pool.getConnection();
        const items = await piecesFor(connection, designerEmail);
        const capacity = await capacityFor(connection, designerEmail);
        const summary = rules.summarise({ items: items, capacity: capacity, currency: 'EGP' });
        res.json({
            designer: { email: designerEmail, name: await studioName(connection, designerEmail) },
            counts: summary.counts,
            earnings: summary.earnings,
            deadlines: summary.deadlines,
            capacity: summary.capacity,
            // Named so the designer knows what the numbers are made of.
            basis: {
                pieces: items.length,
                due_soon_days: rules.DUE_SOON_DAYS,
                note: 'Earnings are the agreed price of your pieces on orders that are not cancelled. Nothing of the platform\'s own cost or margin is included.'
            }
        });
    } catch (err) {
        console.error('Designer workspace error:', err.message);
        res.status(500).json({ error: 'Could not read the workspace' });
    } finally {
        if (connection) connection.release();
    }
});

router.put('/designer/capacity', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const designerEmail = targetDesigner(req, res);
        if (!designerEmail) return;

        const raw = req.body ? req.body.max_active_pieces : null;
        let limit = null;
        if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
            const parsed = Number(raw);
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
                return res.status(400).json({ error: 'A limit is a whole number of pieces between 1 and 500, or empty for no limit' });
            }
            limit = parsed;
        }
        const paused = req.body && (req.body.paused === true || Number(req.body.paused) === 1) ? 1 : 0;

        connection = await pool.getConnection();
        await connection.execute(
            `INSERT INTO designer_capacity (designer_email, max_active_pieces, paused) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE max_active_pieces = VALUES(max_active_pieces), paused = VALUES(paused)`,
            [designerEmail, limit, paused]
        );

        const items = await piecesFor(connection, designerEmail);
        const summary = rules.summarise({ items: items, capacity: { max_active_pieces: limit, paused: paused } });
        res.json({ success: true, capacity: summary.capacity });
    } catch (err) {
        console.error('Designer capacity error:', err.message);
        res.status(500).json({ error: 'Could not save the capacity setting' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = {
    router,
    ensureSchemaOnce,
    schemaReport,
    capacityBlockReason
};
