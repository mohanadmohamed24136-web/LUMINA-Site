// Quotation routes: the designer sends, the customer accepts or asks, and the order
// carries the revision that was actually accepted.
//
// Additive like the other modules. A quotation belongs to one order item, so a piece
// quoted on its own cannot move the price of the rest of the order.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const rules = require('../lib/quotation');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS quotations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        order_item_id INT NOT NULL,
        designer_email VARCHAR(255) DEFAULT NULL,
        customer_email VARCHAR(255) NOT NULL,
        accepted_revision_id INT DEFAULT NULL,
        accepted_revision INT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_item (order_item_id),
        INDEX idx_order (order_id)
    )`,
    `CREATE TABLE IF NOT EXISTS quotation_revisions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        quotation_id INT NOT NULL,
        revision INT NOT NULL,
        price DECIMAL(12,2) NOT NULL,
        lead_time_days INT DEFAULT NULL,
        includes TEXT,
        note VARCHAR(500) DEFAULT NULL,
        expires_at DATETIME DEFAULT NULL,
        state VARCHAR(16) NOT NULL DEFAULT 'sent',
        sent_by VARCHAR(255) NOT NULL,
        sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        accepted_at DATETIME DEFAULT NULL,
        accepted_by VARCHAR(255) DEFAULT NULL,
        question VARCHAR(900) DEFAULT NULL,
        question_at DATETIME DEFAULT NULL,
        answer VARCHAR(900) DEFAULT NULL,
        answered_at DATETIME DEFAULT NULL,
        UNIQUE KEY uniq_revision (quotation_id, revision),
        INDEX idx_state (state)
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

            console.error('quotations: could not create ' + name + ': ' + err.message);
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

router.get('/quotations/ready', async (req, res) => {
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

async function loadThread(connection, quotationId) {
    const [roots] = await connection.execute('SELECT * FROM quotations WHERE id = ?', [quotationId]);
    if (roots.length === 0) return null;
    const root = roots[0];
    const [revisions] = await connection.execute(
        'SELECT * FROM quotation_revisions WHERE quotation_id = ? ORDER BY revision ASC',
        [quotationId]
    );
    return { root: root, revisions: revisions, view: rules.thread(revisions, root.accepted_revision_id) };
}

// One piece's quotation, whoever is entitled to see it: the designer who quotes it,
// the customer who owns the order, or an admin.
router.get('/order-items/:id/quotation', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const itemId = parseInt(req.params.id, 10);
        if (!Number.isInteger(itemId)) return res.status(400).json({ error: 'An order item id is required', code: 'quote_order_item_required' });
        connection = await pool.getConnection();
        const [items] = await connection.execute(
            `SELECT i.id, i.order_id, i.designerEmail, i.product_name, o.user_email, o.status
             FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.id = ?`,
            [itemId]
        );
        if (items.length === 0) return res.status(404).json({ error: 'Order item not found', code: 'quote_order_item_not_found' });
        const item = items[0];
        const isCustomer = String(item.user_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        const isDesigner = String(item.designerEmail || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isCustomer && !isDesigner && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'That piece belongs to somebody else.', code: 'quote_order_item_not_yours' });
        }
        const [roots] = await connection.execute('SELECT * FROM quotations WHERE order_item_id = ?', [itemId]);
        if (roots.length === 0) {
            return res.json({ order_item_id: itemId, product_name: item.product_name, exists: false, current: null, accepted: null, carries: null, revisions: [] });
        }
        const loaded = await loadThread(connection, roots[0].id);
        res.json(Object.assign({ order_item_id: itemId, product_name: item.product_name, exists: true }, loaded.view));
    } catch (err) {
        console.error('Quotation read error:', err.message);
        res.status(500).json({ error: 'Could not read the quotation', code: 'quote_read_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// The designer sends a quotation, or a new revision of one. An admin may send on the
// designer's behalf, which the record says.
router.post('/order-items/:id/quotation', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const itemId = parseInt(req.params.id, 10);
        if (!Number.isInteger(itemId)) return res.status(400).json({ error: 'An order item id is required', code: 'quote_order_item_required' });
        const cleaned = rules.clean(req.body || {});
        if (cleaned.errors.length) return res.status(400).json({ error: cleaned.errors[0], errors: cleaned.errors });

        connection = await pool.getConnection();
        await connection.beginTransaction();
        const [items] = await connection.execute(
            `SELECT i.id, i.order_id, i.designerEmail, o.user_email, o.status
             FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.id = ? FOR UPDATE`,
            [itemId]
        );
        if (items.length === 0) { await connection.rollback(); return res.status(404).json({ error: 'Order item not found', code: 'quote_order_item_not_found' }); }
        const item = items[0];
        const isDesigner = String(item.designerEmail || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isDesigner && req.user.role !== 'admin') {
            await connection.rollback();
            return res.status(403).json({ error: 'Only the designer of this piece can quote it', code: 'quote_designer_only' });
        }
        if (String(item.status) === 'cancelled') {
            await connection.rollback();
            return res.status(409).json({ error: 'This order is cancelled; there is nothing to quote', code: 'quote_order_cancelled' });
        }

        const [roots] = await connection.execute('SELECT * FROM quotations WHERE order_item_id = ? FOR UPDATE', [itemId]);
        let root = roots[0];
        let revisions = [];
        if (root) {
            const [existing] = await connection.execute('SELECT * FROM quotation_revisions WHERE quotation_id = ? ORDER BY revision ASC', [root.id]);
            revisions = existing;
        }
        const current = revisions.length ? revisions[revisions.length - 1] : null;

        if (current && current.state === 'accepted' && !rules.needsNewRevision(current, cleaned)) {
            await connection.rollback();
            return res.status(409).json({ error: 'This quotation is already accepted as it stands. Change the price, the lead time or what it includes to open a new revision.', code: 'quote_already_accepted' });
        }

        if (!root) {
            const [created] = await connection.execute(
                'INSERT INTO quotations (order_id, order_item_id, designer_email, customer_email) VALUES (?, ?, ?, ?)',
                [item.order_id, itemId, item.designerEmail || null, item.user_email]
            );
            root = { id: created.insertId };
        }

        const nextRevision = current ? Number(current.revision) + 1 : 1;
        // Anything the customer had not accepted yet is replaced by the new revision,
        // and an accepted revision is kept as the one the order carries.
        if (current && ['sent', 'question'].includes(String(current.state))) {
            await connection.execute('UPDATE quotation_revisions SET state = ? WHERE id = ?', ['superseded', current.id]);
        }
        await connection.execute(
            `INSERT INTO quotation_revisions (quotation_id, revision, price, lead_time_days, includes, note, expires_at, state, sent_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'sent', ?)`,
            [root.id, nextRevision, cleaned.price, cleaned.lead_time_days, cleaned.includes, cleaned.note,
                cleaned.expires_at, req.user.email]
        );
        await connection.commit();
        const loaded = await loadThread(connection, root.id);
        res.status(201).json({ success: true, revision: nextRevision, quotation: loaded.view });
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Quotation send error:', err.message);
        res.status(500).json({ error: 'Could not send the quotation', code: 'quote_send_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// The customer accepts the revision they were shown. Accepting an older, still-open
// revision is allowed; accepting a lapsed one is not.
router.post('/quotation-revisions/:id/accept', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const revisionId = parseInt(req.params.id, 10);
        if (!Number.isInteger(revisionId)) return res.status(400).json({ error: 'A revision id is required', code: 'quote_revision_required' });
        connection = await pool.getConnection();
        await connection.beginTransaction();
        const [rows] = await connection.execute(
            `SELECT r.*, q.customer_email, q.order_item_id, q.id AS quotation_id, o.status AS order_status
             FROM quotation_revisions r
             JOIN quotations q ON q.id = r.quotation_id
             JOIN orders o ON o.id = q.order_id
             WHERE r.id = ? FOR UPDATE`,
            [revisionId]
        );
        if (rows.length === 0) { await connection.rollback(); return res.status(404).json({ error: 'Quotation revision not found', code: 'quote_revision_not_found' }); }
        const row = rows[0];
        const isCustomer = String(row.customer_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isCustomer && req.user.role !== 'admin') {
            await connection.rollback();
            return res.status(403).json({ error: 'Only the customer on this order can accept a quotation', code: 'quote_customer_only' });
        }
        if (String(row.order_status) === 'cancelled') {
            await connection.rollback();
            return res.status(409).json({ error: 'This order is cancelled', code: 'quote_order_cancelled_short' });
        }
        if (row.state === 'accepted') {
            await connection.rollback();
            return res.status(409).json({ error: 'That revision is already accepted', code: 'quote_revision_accepted' });
        }
        if (rules.isExpired(row)) {
            await connection.execute('UPDATE quotation_revisions SET state = ? WHERE id = ?', ['expired', row.id]);
            await connection.rollback();
            return res.status(409).json({ error: 'That quotation has expired. Ask the designer for a new one.', code: 'quote_expired' });
        }
        if (!rules.acceptable(row)) {
            await connection.rollback();
            return res.status(409).json({ error: 'That revision is no longer open. The newest one is the one to accept.', code: 'quote_revision_closed' });
        }

        await connection.execute(
            'UPDATE quotation_revisions SET state = ?, accepted_at = NOW(), accepted_by = ? WHERE id = ?',
            ['accepted', req.user.email, row.id]
        );
        // The order now carries this revision, and only this one.
        await connection.execute(
            'UPDATE quotations SET accepted_revision_id = ?, accepted_revision = ? WHERE id = ?',
            [row.id, row.revision, row.quotation_id]
        );
        await connection.commit();
        const loaded = await loadThread(connection, row.quotation_id);
        res.json({ success: true, quotation: loaded.view });
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Quotation accept error:', err.message);
        res.status(500).json({ error: 'Could not accept the quotation', code: 'quote_accept_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// The customer asks a question instead of accepting. It holds the revision open and
// puts it in front of the designer, rather than counting as a refusal.
router.post('/quotation-revisions/:id/question', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const revisionId = parseInt(req.params.id, 10);
        const question = String((req.body && req.body.question) || '').trim().slice(0, 900);
        if (!Number.isInteger(revisionId)) return res.status(400).json({ error: 'A revision id is required', code: 'quote_revision_required' });
        if (question.length < 5) return res.status(400).json({ error: 'Write the question you want answered.', code: 'quote_question_required' });
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT r.*, q.customer_email FROM quotation_revisions r JOIN quotations q ON q.id = r.quotation_id WHERE r.id = ?`,
            [revisionId]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Quotation revision not found', code: 'quote_revision_not_found' });
        const row = rows[0];
        const isCustomer = String(row.customer_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isCustomer && req.user.role !== 'admin') return res.status(403).json({ error: 'Only the customer on this order can ask about it', code: 'quote_customer_only' });
        if (row.state === 'accepted') return res.status(409).json({ error: 'That revision is already accepted', code: 'quote_revision_accepted' });
        if (rules.isExpired(row)) {
            await connection.execute('UPDATE quotation_revisions SET state = ? WHERE id = ?', ['expired', row.id]);
            return res.status(409).json({ error: 'That quotation has expired. Ask the designer for a new one.', code: 'quote_expired' });
        }
        await connection.execute(
            'UPDATE quotation_revisions SET state = ?, question = ?, question_at = NOW() WHERE id = ?',
            ['question', question, row.id]
        );
        const loaded = await loadThread(connection, row.quotation_id);
        res.json({ success: true, quotation: loaded.view });
    } catch (err) {
        console.error('Quotation question error:', err.message);
        res.status(500).json({ error: 'Could not send the question', code: 'quote_question_send_failed' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, ensureSchemaOnce, schemaReport };
