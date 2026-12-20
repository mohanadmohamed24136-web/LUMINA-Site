// Fabric substitutions on a real order: the designer proposes, the customer decides,
// and the agreement is only rewritten after they say yes.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const rules = require('../lib/substitution');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS order_substitutions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        order_item_id INT NOT NULL,
        from_material_id INT DEFAULT NULL,
        from_name VARCHAR(160) DEFAULT NULL,
        from_price DECIMAL(12,2) DEFAULT NULL,
        from_unit VARCHAR(20) DEFAULT NULL,
        to_material_id INT NOT NULL,
        to_name VARCHAR(160) NOT NULL,
        to_price DECIMAL(12,2) DEFAULT NULL,
        to_unit VARCHAR(20) DEFAULT NULL,
        metres DECIMAL(10,3) DEFAULT NULL,
        price_delta DECIMAL(12,2) DEFAULT NULL,
        comparable TINYINT(1) NOT NULL DEFAULT 0,
        comparison_note VARCHAR(400) DEFAULT NULL,
        reason VARCHAR(500) NOT NULL,
        state VARCHAR(16) NOT NULL DEFAULT 'proposed',
        proposed_by VARCHAR(255) NOT NULL,
        proposed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        decided_by VARCHAR(255) DEFAULT NULL,
        decided_at DATETIME DEFAULT NULL,
        decision_note VARCHAR(500) DEFAULT NULL,
        INDEX idx_item (order_item_id, proposed_at)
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

            console.error('substitutions: could not create ' + name + ': ' + err.message);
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

router.get('/substitutions/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try { report = await ensureSchemaOnce(); } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({
        ready: report.state === 'done', state: report.state, present: report.present,
        failed: (report.failed || []).map((row) => ({ target: row.target, error: row.error }))
    });
});

// Everything the rules need about one piece: its order, its stage, the fabric on the
// agreement, and how many metres the piece was costed on.
async function itemContext(connection, itemId) {
    const [items] = await connection.execute(
        `SELECT i.id, i.order_id, i.production_stage, i.designerEmail, i.product_name, i.product_id,
                o.status AS order_status, o.user_email
         FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.id = ?`,
        [itemId]
    );
    if (items.length === 0) return null;
    const item = items[0];
    let agreement = null;
    try {
        const [rows] = await connection.execute(
            'SELECT * FROM order_agreements WHERE order_item_id = ? LIMIT 1', [itemId]
        );
        agreement = rows[0] || null;
    } catch (err) { agreement = null; }
    // How many metres the piece was costed on. The specification holds it on its
    // latest version (design_specs -> design_spec_versions.fields_json), so the metres
    // come from the same figure the price was built on rather than a fresh guess.
    let metres = null;
    try {
        const [spec] = await connection.execute(
            `SELECT v.fields_json FROM design_specs s
             JOIN design_spec_versions v ON v.spec_id = s.id
             WHERE s.product_id = ? ORDER BY v.version DESC LIMIT 1`,
            [item.product_id]
        );
        if (spec.length && spec[0].fields_json) {
            const fields = typeof spec[0].fields_json === 'string' ? JSON.parse(spec[0].fields_json) : spec[0].fields_json;
            metres = rules.metresFor(fields && fields.fabric_metres);
        }
    } catch (err) {
        console.error('Substitution: could not read the metres:', err.message);
        metres = null;
    }
    return { item: item, agreement: agreement, metres: metres };
}

async function materialRow(connection, id) {
    const [rows] = await connection.execute('SELECT * FROM materials WHERE id = ?', [id]);
    return rows[0] || null;
}

router.get('/order-items/:id/substitution', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const itemId = parseInt(req.params.id, 10);
        if (!Number.isInteger(itemId)) return res.status(400).json({ error: 'An order item id is required', code: 'substitution_item_required' });
        connection = await pool.getConnection();
        const ctx = await itemContext(connection, itemId);
        if (!ctx) return res.status(404).json({ error: 'Order item not found', code: 'substitution_item_not_found' });
        const isCustomer = String(ctx.item.user_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        const isDesigner = String(ctx.item.designerEmail || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isCustomer && !isDesigner && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'That piece belongs to somebody else.', code: 'substitution_item_not_yours' });
        }
        const [rows] = await connection.execute(
            'SELECT * FROM order_substitutions WHERE order_item_id = ? ORDER BY proposed_at DESC, id DESC',
            [itemId]
        );
        const current = rows.find((row) => row.state === 'proposed') || rows[0] || null;
        res.json({
            order_item_id: itemId,
            current: rules.view(current),
            history: rows.map(rules.view),
            metres: ctx.metres,
            material_on_order: ctx.agreement
                ? { id: ctx.agreement.material_id, name: ctx.agreement.material_name }
                : null
        });
    } catch (err) {
        console.error('Substitution read error:', err.message);
        res.status(500).json({ error: 'Could not read the substitutions', code: 'substitution_read_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// The designer proposes. The customer is not asked twice: while one proposal is open,
// a second one replaces it, because two live questions on one piece is not a choice.
router.post('/order-items/:id/substitution', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const itemId = parseInt(req.params.id, 10);
        if (!Number.isInteger(itemId)) return res.status(400).json({ error: 'An order item id is required', code: 'substitution_item_required' });
        const cleaned = rules.cleanProposal(req.body || {});
        if (cleaned.errors.length) return res.status(400).json({ error: cleaned.errors[0], errors: cleaned.errors, code: (cleaned.codes || [])[0] });

        connection = await pool.getConnection();
        const ctx = await itemContext(connection, itemId);
        if (!ctx) return res.status(404).json({ error: 'Order item not found', code: 'substitution_item_not_found' });
        const isDesigner = String(ctx.item.designerEmail || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isDesigner && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Only the designer of this piece can propose a substitute', code: 'substitution_designer_only' });
        }
        const to = await materialRow(connection, cleaned.materialId);
        if (!to) return res.status(404).json({ error: 'That fabric is not in the library', code: 'substitution_fabric_unknown' });
        let from = null;
        if (ctx.agreement && ctx.agreement.material_id) from = await materialRow(connection, ctx.agreement.material_id);
        if (!from && ctx.agreement) {
            from = { id: null, name: ctx.agreement.material_name, price_amount: null, price_unit: null, quote_only: 1, availability: null };
        }
        const check = rules.canPropose({ order: { status: ctx.item.order_status }, item: ctx.item, from: from, to: to });
        if (!check.ok) return res.status(409).json({ error: check.reason });

        const impact = rules.priceImpact({ from: from, to: to, metres: ctx.metres });
        await connection.execute(
            `INSERT INTO order_substitutions
             (order_id, order_item_id, from_material_id, from_name, from_price, from_unit, to_material_id, to_name, to_price, to_unit,
              metres, price_delta, comparable, comparison_note, reason, state, proposed_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'proposed', ?)`,
            [ctx.item.order_id, itemId, from ? from.id : null, from ? from.name : null,
                from && !from.quote_only ? from.price_amount : null, from ? from.price_unit : null,
                to.id, to.name, to.quote_only ? null : to.price_amount, to.price_unit,
                impact.metres || null, impact.comparable ? impact.delta : null, impact.comparable ? 1 : 0,
                impact.comparable ? null : String(impact.reason || '').slice(0, 400), cleaned.reason, req.user.email]
        );
        const [rows] = await connection.execute(
            'SELECT * FROM order_substitutions WHERE order_item_id = ? ORDER BY id DESC LIMIT 1', [itemId]
        );
        res.status(201).json({ success: true, substitution: rules.view(rows[0]), impact: impact });
    } catch (err) {
        console.error('Substitution propose error:', err.message);
        res.status(500).json({ error: 'Could not record the substitution', code: 'substitution_save_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// The customer's decision. Approving is the only thing that changes the agreement, and
// it happens here, once, inside the same transaction as the record of who approved it.
router.post('/substitutions/:id/decide', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        const decision = String((req.body && req.body.decision) || '').toLowerCase();
        const note = req.body && req.body.note ? String(req.body.note).trim().slice(0, 500) : null;
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A substitution id is required', code: 'substitution_id_required' });
        if (!['approve', 'decline'].includes(decision)) return res.status(400).json({ error: 'Say approve or decline', code: 'substitution_decision_invalid' });

        connection = await pool.getConnection();
        await connection.beginTransaction();
        const [rows] = await connection.execute('SELECT * FROM order_substitutions WHERE id = ? FOR UPDATE', [id]);
        if (rows.length === 0) { await connection.rollback(); return res.status(404).json({ error: 'Substitution not found', code: 'substitution_not_found' }); }
        const sub = rows[0];
        const ctx = await itemContext(connection, sub.order_item_id);
        if (!ctx) { await connection.rollback(); return res.status(404).json({ error: 'Order item not found', code: 'substitution_item_not_found' }); }
        const isCustomer = String(ctx.item.user_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isCustomer && req.user.role !== 'admin') {
            await connection.rollback();
            return res.status(403).json({ error: 'Only the customer on this order can decide this', code: 'substitution_customer_only' });
        }
        if (sub.state !== 'proposed') {
            await connection.rollback();
            return res.status(409).json({ error: 'That proposal is already ' + rules.label(sub.state).toLowerCase() });
        }
        if (String(ctx.item.order_status) === 'cancelled') {
            await connection.rollback();
            return res.status(409).json({ error: 'This order is cancelled; there is nothing to make.', code: 'substitution_order_cancelled' });
        }
        if (rules.TOO_LATE_STAGES.includes(String(ctx.item.production_stage || ''))) {
            await connection.rollback();
            return res.status(409).json({ error: 'This piece is already in production; the fabric is cut.', code: 'substitution_in_production' });
        }

        await connection.execute(
            'UPDATE order_substitutions SET state = ?, decided_by = ?, decided_at = NOW(), decision_note = ? WHERE id = ?',
            [decision === 'approve' ? 'approved' : 'declined', req.user.email, note, id]
        );

        if (decision === 'approve') {
            // The agreement now names the fabric the customer agreed to.
            try {
                await connection.execute(
                    'UPDATE order_agreements SET material_id = ?, material_name = ? WHERE order_item_id = ?',
                    [sub.to_material_id, sub.to_name, sub.order_item_id]
                );
            } catch (err) {
                console.error('Substitution: agreement not updated:', err.message);
            }
            // And the order's own record says so, in words the customer reads.
            try {
                const orderPassport = require('./order-passport');
                await orderPassport.recordStageEvent(connection, {
                    orderId: sub.order_id,
                    orderItemId: sub.order_item_id,
                    scope: 'item',
                    from: ctx.item.production_stage || null,
                    to: ctx.item.production_stage || null,
                    actorEmail: req.user.email,
                    actorRole: 'customer',
                    note: 'Fabric changed to ' + sub.to_name + ', approved by the customer'
                });
            } catch (err) {
                console.error('Substitution: stage event not written:', err.message);
            }
        }
        await connection.commit();
        const [updated] = await connection.execute('SELECT * FROM order_substitutions WHERE id = ?', [id]);
        res.json({ success: true, substitution: rules.view(updated[0]) });
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Substitution decide error:', err.message);
        res.status(500).json({ error: 'Could not save the decision', code: 'substitution_decision_failed' });
    } finally {
        if (connection) connection.release();
    }
});

// The designer takes back a proposal the customer has not answered yet.
router.post('/substitutions/:id/withdraw', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A substitution id is required', code: 'substitution_id_required' });
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT * FROM order_substitutions WHERE id = ?', [id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Substitution not found', code: 'substitution_not_found' });
        if (String(rows[0].proposed_by || '').toLowerCase() !== String(req.user.email || '').toLowerCase() && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'That proposal is not yours to withdraw', code: 'substitution_withdraw_not_owner' });
        }
        if (rows[0].state !== 'proposed') return res.status(409).json({ error: 'That proposal is already decided', code: 'substitution_withdraw_decided' });
        await connection.execute('UPDATE order_substitutions SET state = ?, decided_at = NOW() WHERE id = ?', ['withdrawn', id]);
        const [updated] = await connection.execute('SELECT * FROM order_substitutions WHERE id = ?', [id]);
        res.json({ success: true, substitution: rules.view(updated[0]) });
    } catch (err) {
        console.error('Substitution withdraw error:', err.message);
        res.status(500).json({ error: 'Could not withdraw the proposal', code: 'substitution_withdraw_failed' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, ensureSchemaOnce, schemaReport };
