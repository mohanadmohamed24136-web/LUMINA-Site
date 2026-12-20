// Circular: an alteration, a repair or a redesign on a piece the customer received.
//
// The request is tied to the piece (order and item) and to the measurement sheet version
// it was cut from, so nobody has to remember which numbers the garment was made to. The
// state moves through a trail that records who moved it, when, and who did the work.
// There is no marketplace and no scheduling here: a request is a conversation about one
// garment, and the studio answers it.

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin, requireDesigner } = require('../middleware/auth');
const rules = require('../lib/circular');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS circular_requests (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(24) NOT NULL,
        order_id INT NOT NULL,
        order_item_id INT NOT NULL,
        user_email VARCHAR(255) NOT NULL,
        designer_email VARCHAR(255) DEFAULT NULL,
        service VARCHAR(20) NOT NULL,
        reason VARCHAR(1000) NOT NULL,
        details VARCHAR(2000) DEFAULT NULL,
        state VARCHAR(20) NOT NULL DEFAULT 'requested',
        measurement_profile_id INT DEFAULT NULL,
        measurement_version INT DEFAULT NULL,
        cut_values_json JSON DEFAULT NULL,
        quoted_amount DECIMAL(12,2) DEFAULT NULL,
        currency VARCHAR(8) NOT NULL DEFAULT 'EGP',
        quote_note VARCHAR(500) DEFAULT NULL,
        quoted_by VARCHAR(255) DEFAULT NULL,
        quoted_at DATETIME DEFAULT NULL,
        accepted_at DATETIME DEFAULT NULL,
        work_started_at DATETIME DEFAULT NULL,
        completed_at DATETIME DEFAULT NULL,
        worked_by VARCHAR(255) DEFAULT NULL,
        work_note VARCHAR(500) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_code (code),
        INDEX idx_owner (user_email, state),
        INDEX idx_designer (designer_email, state),
        INDEX idx_item (order_item_id)
    )`,
    `CREATE TABLE IF NOT EXISTS circular_events (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        from_state VARCHAR(20) DEFAULT NULL,
        to_state VARCHAR(20) NOT NULL,
        actor_email VARCHAR(255) DEFAULT NULL,
        actor_role VARCHAR(20) DEFAULT NULL,
        note VARCHAR(500) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_request (request_id, created_at)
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

            console.error('circular: could not create ' + name + ': ' + err.message);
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

router.get('/circular/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try { report = await ensureSchemaOnce(); } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({ ready: report.state === 'done', state: report.state, present: report.present, failed: report.failed });
});

function parseJson(value, fallback) {
    if (!value) return fallback;
    if (typeof value === 'object') return value;
    try { return JSON.parse(value); } catch (err) { return fallback; }
}

async function recordEvent(connection, requestId, from, to, actor, role, note) {
    await connection.execute(
        'INSERT INTO circular_events (request_id, from_state, to_state, actor_email, actor_role, note) VALUES (?, ?, ?, ?, ?, ?)',
        [requestId, from, to, actor || null, role || null, String(note || '').slice(0, 500) || null]
    );
}

function requestView(row, events) {
    return {
        id: row.id,
        code: row.code,
        order_id: row.order_id,
        order_item_id: row.order_item_id,
        service: row.service,
        service_label: rules.SERVICE_LABELS[row.service] || row.service,
        reason: row.reason,
        details: row.details,
        state: row.state,
        stage_label: rules.stageLabel(row),
        piece: {
            order_id: row.order_id,
            order_item_id: row.order_item_id,
            product_name: row.product_name || null,
            cut_from_sheet: row.measurement_profile_id,
            cut_from_version: row.measurement_version,
            cut_values: parseJson(row.cut_values_json, null)
        },
        quote: row.quoted_amount === null ? null : {
            amount: Number(row.quoted_amount),
            currency: row.currency,
            note: row.quote_note,
            quoted_by: row.quoted_by,
            quoted_at: row.quoted_at
        },
        worked_by: row.worked_by,
        work_note: row.work_note,
        accepted_at: row.accepted_at,
        work_started_at: row.work_started_at,
        completed_at: row.completed_at,
        created_at: row.created_at,
        trail: (events || []).map((e) => ({
            from: e.from_state,
            to: e.to_state,
            by: e.actor_email,
            role: e.actor_role,
            note: e.note,
            at: e.created_at
        }))
    };
}

async function loadWithEvents(connection, id) {
    const [rows] = await connection.execute(
        `SELECT c.*, i.product_name FROM circular_requests c
         LEFT JOIN order_items i ON i.id = c.order_item_id WHERE c.id = ?`,
        [id]
    );
    if (!rows[0]) return null;
    const [events] = await connection.execute('SELECT * FROM circular_events WHERE request_id = ? ORDER BY id ASC', [id]);
    return requestView(rows[0], events);
}

// A customer asks about a piece they received. The piece is checked, not trusted from
// the body: the order and the item must both belong to the caller, and the order must
// say the piece was delivered.
router.post('/circular/requests', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const cleaned = rules.cleanRequest(req.body || {});
        if (cleaned.errors.length) return res.status(400).json({ error: cleaned.errors[0], errors: cleaned.errors, code: (cleaned.codes || [])[0] });

        const itemId = Number((req.body || {}).order_item_id);
        if (!Number.isFinite(itemId)) return res.status(400).json({ error: 'Which piece is this about?', code: 'circular_piece_required' });
        const [items] = await connection.execute(
            `SELECT i.*, o.user_email AS order_email, o.status AS order_status, p.name AS product_name
             FROM order_items i JOIN orders o ON o.id = i.order_id
             LEFT JOIN products p ON p.id = i.product_id
             WHERE i.id = ?`,
            [itemId]
        );
        const item = items[0];
        if (!item) return res.status(404).json({ error: 'Piece not found', code: 'circular_piece_not_found' });
        if (String(item.order_email || '').toLowerCase() !== String(req.user.email || '').toLowerCase()) {
            return res.status(404).json({ error: 'Piece not found', code: 'circular_piece_not_found' });
        }
        if (!rules.isReceived({ status: item.order_status }, item)) {
            return res.status(409).json({ error: 'A request is for a piece you have received: this order is not delivered yet', code: 'circular_not_delivered' });
        }

        // The sheet this piece was cut from, and the version whose numbers the snapshot
        // holds. If they cannot be matched the request says so instead of guessing.
        let profileId = item.measurement_profile_id || null;
        let version = null;
        let cutValues = null;
        const [snapshots] = await connection.execute(
            'SELECT * FROM measurement_snapshots WHERE order_item_id = ?',
            [itemId]
        );
        if (snapshots[0]) {
            profileId = snapshots[0].profile_id || profileId;
            cutValues = parseJson(snapshots[0].values_json, null);
            if (profileId) {
                const [versions] = await connection.execute(
                    'SELECT version, values_json FROM measurement_versions WHERE profile_id = ? ORDER BY version DESC',
                    [profileId]
                );
                for (const row of versions) {
                    if (rules.versionCheck(cutValues, parseJson(row.values_json, {})).matches) {
                        version = row.version;
                        break;
                    }
                }
            }
        }

        const code = 'LUM-CIR-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        const [created] = await connection.execute(
            `INSERT INTO circular_requests (code, order_id, order_item_id, user_email, designer_email, service, reason, details,
                state, measurement_profile_id, measurement_version, cut_values_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?)`,
            [code, item.order_id, itemId, req.user.email, item.designerEmail || null, cleaned.service,
             cleaned.reason, cleaned.details || null, profileId, version, cutValues ? JSON.stringify(cutValues) : null]
        );
        await recordEvent(connection, created.insertId, null, 'requested', req.user.email, 'customer', cleaned.reason.slice(0, 200));
        res.status(201).json({ request: await loadWithEvents(connection, created.insertId) });
    } catch (err) {
        console.error('Circular request error:', err.message);
        res.status(500).json({ error: 'Could not record the request', code: 'circular_save_failed' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/circular/requests', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const email = String(req.user.email || '').toLowerCase();
        const [rows] = await connection.execute(
            `SELECT c.*, i.product_name FROM circular_requests c
             LEFT JOIN order_items i ON i.id = c.order_item_id
             WHERE LOWER(c.user_email) = ? OR LOWER(c.designer_email) = ?
             ORDER BY c.id DESC`,
            [email, email]
        );
        const requests = [];
        for (const row of rows) {
            const [events] = await connection.execute('SELECT * FROM circular_events WHERE request_id = ? ORDER BY id ASC', [row.id]);
            requests.push(requestView(row, events));
        }
        res.json({ requests });
    } catch (err) {
        console.error('Circular list error:', err.message);
        res.status(500).json({ error: 'Could not read your requests', code: 'circular_read_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// One request, for the customer who asked, the designer whose piece it is, or an admin.
async function loadForViewer(connection, req, res) {
    const id = Number(req.params.id);
    const [rows] = await connection.execute('SELECT * FROM circular_requests WHERE id = ?', [id]);
    const row = rows[0];
    if (!row) { res.status(404).json({ error: 'Request not found', code: 'circular_not_found' }); return null; }
    const email = String(req.user.email || '').toLowerCase();
    const isOwner = String(row.user_email).toLowerCase() === email;
    const isDesigner = String(row.designer_email || '').toLowerCase() === email;
    if (!isOwner && !isDesigner && req.user.role !== 'admin') {
        res.status(404).json({ error: 'Request not found', code: 'circular_not_found' });
        return null;
    }
    return row;
}

router.get('/circular/requests/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const row = await loadForViewer(connection, req, res);
        if (!row) return;
        res.json({ request: await loadWithEvents(connection, row.id) });
    } catch (err) {
        console.error('Circular read error:', err.message);
        res.status(500).json({ error: 'Could not read the request', code: 'circular_one_read_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// One mover for every state change, so the rule that decides who may move what lives in
// one place and the trail cannot be skipped.
async function move(connection, row, toState, actor, role, note) {
    const allowed = rules.canMove(row.state, toState, role);
    if (!allowed) {
        return { error: 'A ' + role + ' cannot move a request from ' + row.state + ' to ' + toState, status: 403 };
    }
    const fields = ['state = ?'];
    const params = [toState];
    if (toState === 'accepted') { fields.push('accepted_at = NOW()'); }
    if (toState === 'in_work') { fields.push('work_started_at = NOW()'); }
    if (toState === 'completed') { fields.push('completed_at = NOW()'); }
    params.push(row.id);
    await connection.execute('UPDATE circular_requests SET ' + fields.join(', ') + ' WHERE id = ?', params);
    await recordEvent(connection, row.id, row.state, toState, actor, role, note);
    return { ok: true };
}

router.post('/circular/requests/:id/quote', requireAuth, requireDesigner, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const row = await loadForViewer(connection, req, res);
        if (!row) return;
        if (row.state !== 'requested') return res.status(409).json({ error: 'This request is not waiting for a quote', code: 'circular_not_awaiting_quote' });
        const cleaned = rules.cleanQuote(req.body || {});
        if (cleaned.errors.length) return res.status(400).json({ error: cleaned.errors[0], errors: cleaned.errors, code: (cleaned.codes || [])[0] });
        await connection.execute(
            `UPDATE circular_requests SET quoted_amount = ?, quote_note = ?, quoted_by = ?, quoted_at = NOW(),
                currency = ? WHERE id = ?`,
            [cleaned.amount, cleaned.note, req.user.email, String((req.body || {}).currency || 'EGP').slice(0, 8), row.id]
        );
        const moved = await move(connection, row, 'quoted', req.user.email, req.user.role === 'admin' ? 'admin' : 'designer', cleaned.note);
        if (moved.error) return res.status(moved.status).json({ error: moved.error });
        res.json({ request: await loadWithEvents(connection, row.id) });
    } catch (err) {
        console.error('Circular quote error:', err.message);
        res.status(500).json({ error: 'Could not record the quote', code: 'circular_quote_save_failed' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/circular/requests/:id/accept', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const row = await loadForViewer(connection, req, res);
        if (!row) return;
        if (String(row.user_email).toLowerCase() !== String(req.user.email || '').toLowerCase()) {
            return res.status(403).json({ error: 'Only the customer who asked can accept the quote', code: 'circular_accept_customer_only' });
        }
        const moved = await move(connection, row, 'accepted', req.user.email, 'customer', (req.body || {}).note);
        if (moved.error) return res.status(moved.status).json({ error: moved.error });
        res.json({ request: await loadWithEvents(connection, row.id) });
    } catch (err) {
        console.error('Circular accept error:', err.message);
        res.status(500).json({ error: 'Could not accept the quote', code: 'circular_accept_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// Starting and finishing are the studio's. Completion records who did the work, because
// "done" with no name is not something a customer can hold anyone to.
router.post('/circular/requests/:id/work', requireAuth, requireDesigner, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const row = await loadForViewer(connection, req, res);
        if (!row) return;
        const workedBy = String((req.body || {}).worked_by || req.user.email).trim().slice(0, 255);
        const note = String((req.body || {}).note || '').trim().slice(0, 500) || null;
        if (row.state === 'accepted') {
            await connection.execute('UPDATE circular_requests SET worked_by = ? WHERE id = ?', [workedBy, row.id]);
            const moved = await move(connection, row, 'in_work', req.user.email, req.user.role === 'admin' ? 'admin' : 'designer', note);
            if (moved.error) return res.status(moved.status).json({ error: moved.error });
        } else if (row.state === 'in_work') {
            if (note === null) return res.status(400).json({ error: 'Say what was done: the note is the record', code: 'circular_note_required' });
            await connection.execute('UPDATE circular_requests SET worked_by = ?, work_note = ? WHERE id = ?', [workedBy, note, row.id]);
            const moved = await move(connection, row, 'completed', req.user.email, req.user.role === 'admin' ? 'admin' : 'designer', note);
            if (moved.error) return res.status(moved.status).json({ error: moved.error });
        } else {
            return res.status(409).json({ error: 'This request is not in a state the studio can move: ' + row.state, code: 'circular_state_cannot_move', params: { state: row.state } });
        }
        res.json({ request: await loadWithEvents(connection, row.id) });
    } catch (err) {
        console.error('Circular work error:', err.message);
        res.status(500).json({ error: 'Could not record the work', code: 'circular_work_save_failed' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/circular/requests/:id/decline', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const row = await loadForViewer(connection, req, res);
        if (!row) return;
        const note = String((req.body || {}).note || '').trim().slice(0, 500);
        if (note.length < 10) return res.status(400).json({ error: 'Say why: a refusal with no reason is not an answer', code: 'circular_refusal_reason_required' });
        const role = String(row.user_email).toLowerCase() === String(req.user.email || '').toLowerCase()
            ? 'customer'
            : (req.user.role === 'admin' ? 'admin' : 'designer');
        const moved = await move(connection, row, 'declined', req.user.email, role, note);
        if (moved.error) return res.status(moved.status).json({ error: moved.error });
        res.json({ request: await loadWithEvents(connection, row.id) });
    } catch (err) {
        console.error('Circular decline error:', err.message);
        res.status(500).json({ error: 'Could not record the refusal', code: 'circular_refusal_save_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// Admin cleanup for verification rows: the trail goes with the request.
router.delete('/admin/circular/requests/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const [rows] = await connection.execute('SELECT * FROM circular_requests WHERE id = ?', [id]);
        if (!rows[0]) return res.status(404).json({ error: 'Request not found', code: 'circular_not_found' });
        const [events] = await connection.execute('DELETE FROM circular_events WHERE request_id = ?', [id]);
        await connection.execute('DELETE FROM circular_requests WHERE id = ?', [id]);
        res.json({ removed: { request: { id, code: rows[0].code }, events: events.affectedRows } });
    } catch (err) {
        console.error('Circular delete error:', err.message);
        res.status(500).json({ error: 'Could not remove the request', code: 'circular_remove_failed' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, schemaReport };
