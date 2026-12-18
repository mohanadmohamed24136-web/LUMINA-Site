// The production network: workshops and factories as records, not as a text box.
//
// Two rules from the blueprint hold this module together.
//   1. Nothing is auto-assigned. A person chooses the workshop for an order, and the
//      choice is stored with who made it and when.
//   2. A workshop nobody has spoken to is unverified, and attaching one to a real
//      order cannot happen silently: the admin has to say so, and that is recorded
//      on the assignment too.
//
// The seed is the shortlist researched on 12 December: sixteen makers in Gharbia and
// the Delta, every one of them read from its own listing or a business directory and
// none of them called. They arrive unverified, with the listing they came from kept
// on the record, because that is exactly what they are.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { SEED } = require('../lib/workshops');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS production_partners (
        id INT AUTO_INCREMENT PRIMARY KEY,
        business_name VARCHAR(255) NOT NULL,
        area VARCHAR(160) DEFAULT NULL,
        location VARCHAR(500) DEFAULT NULL,
        contact_phones VARCHAR(255) DEFAULT NULL,
        contact_other VARCHAR(255) DEFAULT NULL,
        specialties TEXT,
        garment_categories VARCHAR(500) DEFAULT NULL,
        equipment VARCHAR(500) DEFAULT NULL,
        capacity_note VARCHAR(255) DEFAULT NULL,
        min_order VARCHAR(160) DEFAULT NULL,
        turnaround VARCHAR(160) DEFAULT NULL,
        pricing_note VARCHAR(255) DEFAULT NULL,
        quote_only TINYINT(1) NOT NULL DEFAULT 1,
        portfolio_url VARCHAR(1000) DEFAULT NULL,
        source_url VARCHAR(1000) DEFAULT NULL,
        source_note VARCHAR(500) DEFAULT NULL,
        research_note TEXT,
        verification_state VARCHAR(16) NOT NULL DEFAULT 'unverified',
        verified_by VARCHAR(255) DEFAULT NULL,
        verified_at DATETIME DEFAULT NULL,
        verification_note VARCHAR(500) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_state (verification_state)
    )`,
    `CREATE TABLE IF NOT EXISTS order_workshop_assignments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        partner_id INT NOT NULL,
        assigned_by VARCHAR(255) NOT NULL,
        assigned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        partner_state_at_assignment VARCHAR(16) NOT NULL,
        unverified_ack TINYINT(1) NOT NULL DEFAULT 0,
        note VARCHAR(500) DEFAULT NULL,
        INDEX idx_order (order_id, assigned_at)
    )`
];

// Read on 12 December 2026 from each business's own posts mirrored on a directory, or
// from 140online, dalileg, fashyas, findglocal, gemlis or madeinegyptgate. No workshop
// was called, so no price, minimum or date here is a quote.

async function seedIfEmpty(connection, report) {
    try {
        const [rows] = await connection.execute('SELECT COUNT(*) AS n FROM production_partners');
        if (Number(rows[0].n) > 0) {
            report.seeded = 0;
            return;
        }
        let seeded = 0;
        for (const partner of SEED) {
            await connection.execute(
                `INSERT INTO production_partners
                 (business_name, area, location, contact_phones, contact_other, specialties, garment_categories,
                  equipment, capacity_note, min_order, turnaround, pricing_note, quote_only, portfolio_url,
                  source_url, source_note, research_note, verification_state)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified')`,
                [partner.business_name, partner.area || null, partner.location || null, partner.contact_phones || null,
                    partner.contact_other || null, partner.specialties || null, partner.garment_categories || null,
                    partner.equipment || null, partner.capacity_note || null, partner.min_order || null,
                    partner.turnaround || null, partner.pricing_note || null, 1, partner.portfolio_url || null,
                    partner.source_url || null, partner.source_note || null, partner.research_note || null]
            );
            seeded += 1;
        }
        report.seeded = seeded;
    } catch (err) {
        report.failed.push({ target: 'seed', error: codeOf(err) });

        console.error('workshops: could not seed the researched shortlist: ' + err.message);
    }
}

// Capacity as a number, separate from the free-text note, so ranking can use it. Each
// column is added only when it is missing; the guard never rewrites existing rows.
const COLUMNS = [
    { name: 'capacity_pieces_month', ddl: 'ALTER TABLE production_partners ADD COLUMN capacity_pieces_month INT DEFAULT NULL' },
    { name: 'turnaround_days', ddl: 'ALTER TABLE production_partners ADD COLUMN turnaround_days INT DEFAULT NULL' },
    { name: 'capacity_source', ddl: 'ALTER TABLE production_partners ADD COLUMN capacity_source VARCHAR(500) DEFAULT NULL' },
    { name: 'capacity_recorded_by', ddl: 'ALTER TABLE production_partners ADD COLUMN capacity_recorded_by VARCHAR(255) DEFAULT NULL' },
    { name: 'capacity_recorded_at', ddl: 'ALTER TABLE production_partners ADD COLUMN capacity_recorded_at DATETIME DEFAULT NULL' }
];

async function ensureColumns(connection, report) {
    const [present] = await connection.execute('SHOW COLUMNS FROM production_partners');
    const have = new Set(present.map((row) => row.Field));
    for (const column of COLUMNS) {
        if (have.has(column.name)) {
            report.present.push('production_partners.' + column.name);
            continue;
        }
        try {
            await connection.execute(column.ddl);
            report.applied.push('production_partners.' + column.name);
        } catch (err) {
            report.failed.push({ target: 'production_partners.' + column.name, error: codeOf(err) });

            console.error('workshops: could not add ' + column.name + ': ' + err.message);
        }
    }
}

async function ensureSchema(connection) {
    const report = { state: 'running', applied: [], present: [], failed: [], seeded: 0 };
    for (const ddl of TABLES) {
        const name = (ddl.match(/CREATE TABLE IF NOT EXISTS\s+(\w+)/) || [])[1] || 'table';
        try {
            await connection.execute(ddl);
            report.present.push(name);
        } catch (err) {
            report.failed.push({ target: name, error: codeOf(err) });

            console.error('workshops: could not create ' + name + ': ' + err.message);
        }
    }
    await ensureColumns(connection, report);
    if (report.failed.length === 0) await seedIfEmpty(connection, report);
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
            lastReport = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }], seeded: 0 };
            throw err;
        });
    }
    return schemaPromise;
}

function schemaReport() {
    return lastReport;
}

router.get('/production-partners/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try {
            report = await ensureSchemaOnce();
        } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }], seeded: 0 };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({
        ready: report.state === 'done',
        state: report.state,
        present: report.present,
        seeded: report.seeded || 0,
        failed: (report.failed || []).map((row) => ({ target: row.target, error: row.error }))
    });
});

function partnerView(row) {
    return {
        id: row.id,
        business_name: row.business_name,
        area: row.area,
        location: row.location,
        contact_phones: row.contact_phones,
        contact_other: row.contact_other,
        specialties: row.specialties,
        garment_categories: row.garment_categories,
        equipment: row.equipment,
        capacity_note: row.capacity_note,
        capacity_pieces_month: row.capacity_pieces_month === null || row.capacity_pieces_month === undefined ? null : Number(row.capacity_pieces_month),
        turnaround_days: row.turnaround_days === null || row.turnaround_days === undefined ? null : Number(row.turnaround_days),
        capacity_source: row.capacity_source || null,
        capacity_recorded_by: row.capacity_recorded_by || null,
        capacity_recorded_at: row.capacity_recorded_at || null,
        min_order: row.min_order,
        turnaround: row.turnaround,
        pricing_note: row.pricing_note,
        quote_only: Number(row.quote_only) === 1,
        portfolio_url: row.portfolio_url,
        source_url: row.source_url,
        source_note: row.source_note,
        research_note: row.research_note,
        verification_state: row.verification_state,
        verified_by: row.verified_by,
        verified_at: row.verified_at,
        verification_note: row.verification_note
    };
}

// The admin's list. Every partner, verified or not, because an unverified one still
// has to be visible for the admin to call it.
router.get('/admin/production-partners', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT * FROM production_partners ORDER BY id ASC');
        const [counts] = await connection.execute(
            'SELECT partner_id, COUNT(*) AS n FROM order_workshop_assignments GROUP BY partner_id'
        );
        const assigned = {};
        for (const row of counts) assigned[row.partner_id] = Number(row.n);

        // What each partner actually did, from the stage records. The promised date is the
        // longest listing lead time on the order counted from the order date; a piece with
        // no lead time is counted as having no promise rather than as on time.
        const [history] = await connection.execute(
            `SELECT a.partner_id,
                    COUNT(DISTINCT a.order_id) AS pieces,
                    AVG(CASE WHEN d.delivered_at IS NULL THEN NULL ELSE TIMESTAMPDIFF(DAY, o.created_at, d.delivered_at) END) AS avg_days,
                    SUM(CASE WHEN d.delivered_at IS NULL OR p.lead_time_days IS NULL THEN 0
                             WHEN d.delivered_at <= DATE_ADD(o.created_at, INTERVAL p.lead_time_days DAY) THEN 1 ELSE 0 END) AS on_time,
                    SUM(CASE WHEN d.delivered_at IS NULL OR p.lead_time_days IS NULL THEN 0
                             WHEN d.delivered_at > DATE_ADD(o.created_at, INTERVAL p.lead_time_days DAY) THEN 1 ELSE 0 END) AS late,
                    SUM(CASE WHEN d.delivered_at IS NULL OR p.lead_time_days IS NULL THEN 1 ELSE 0 END) AS no_promise,
                    SUM(CASE WHEN d.delivered_at IS NULL THEN 1 ELSE 0 END) AS still_open
             FROM order_workshop_assignments a
             JOIN orders o ON o.id = a.order_id AND o.status <> 'cancelled'
             LEFT JOIN (SELECT order_id, MIN(created_at) AS delivered_at FROM order_stage_events WHERE to_stage = 'delivery' GROUP BY order_id) d
                    ON d.order_id = a.order_id
             LEFT JOIN (SELECT i.order_id, MAX(pr.lead_time_days) AS lead_time_days FROM order_items i
                        JOIN products pr ON pr.id = i.product_id GROUP BY i.order_id) p
                    ON p.order_id = a.order_id
             GROUP BY a.partner_id`
        );
        const [cases] = await connection.execute(
            `SELECT a.partner_id, COUNT(*) AS n
             FROM fit_cases c
             JOIN order_items i ON i.id = c.order_item_id
             JOIN order_workshop_assignments a ON a.order_id = i.order_id
             WHERE c.kind IN ('defect', 'repair')
             GROUP BY a.partner_id`
        );
        const casesByPartner = {};
        for (const row of cases) casesByPartner[row.partner_id] = Number(row.n);
        const historyByPartner = {};
        for (const row of history) {
            historyByPartner[row.partner_id] = {
                pieces: Number(row.pieces || 0),
                delivered: Number(row.pieces || 0) - Number(row.still_open || 0),
                avg_days: row.avg_days === null || row.avg_days === undefined ? null : Math.round(Number(row.avg_days) * 10) / 10,
                on_time: Number(row.on_time || 0),
                late: Number(row.late || 0),
                no_promise: Number(row.no_promise || 0),
                defect_cases: casesByPartner[row.partner_id] || 0,
                note: Number(row.pieces || 0) === 0
                    ? 'No piece has been assigned to this workshop, so there is no record of what it delivers.'
                    : null
            };
        }
        res.json({
            partners: rows.map((row) => Object.assign(partnerView(row), {
                assignments: assigned[row.id] || 0,
                history: historyByPartner[row.id] || { pieces: 0, delivered: 0, avg_days: null, on_time: 0, late: 0, no_promise: 0, defect_cases: 0, note: 'No piece has been assigned to this workshop, so there is no record of what it delivers.' }
            })),
            states: ['unverified', 'verified', 'rejected']
        });
    } catch (err) {
        console.error('Production partners error:', err.message);
        res.status(500).json({ error: 'Could not read the production partners' });
    } finally {
        if (connection) connection.release();
    }
});

// The verification state is the admin's to set, and only after a person has actually
// spoken to the workshop. The note says who said what.
router.put('/admin/production-partners/:id/verification', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A partner id is required' });
        const state = String((req.body && req.body.state) || '');
        if (!['unverified', 'verified', 'rejected'].includes(state)) {
            return res.status(400).json({ error: 'State must be unverified, verified or rejected' });
        }
        const note = req.body && req.body.note ? String(req.body.note).slice(0, 500) : null;
        if (state !== 'unverified' && (!note || note.trim().length < 3)) {
            return res.status(400).json({ error: 'Say what you learned on the call: a state without a note is a guess' });
        }
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'UPDATE production_partners SET verification_state = ?, verified_by = ?, verified_at = NOW(), verification_note = ? WHERE id = ?',
            [state, req.user.email, note, id]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Partner not found' });
        const [rows] = await connection.execute('SELECT * FROM production_partners WHERE id = ?', [id]);
        res.json({ success: true, partner: partnerView(rows[0]) });
    } catch (err) {
        console.error('Partner verification error:', err.message);
        res.status(500).json({ error: 'Could not save the verification' });
    } finally {
        if (connection) connection.release();
    }
});

// Who is making this order, and who said so. One order keeps its whole assignment
// history; the newest row is the current one.
router.get('/admin/orders/:id/assignment', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const orderId = parseInt(req.params.id, 10);
        if (!Number.isInteger(orderId)) return res.status(400).json({ error: 'An order id is required' });
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT a.*, p.business_name, p.verification_state
             FROM order_workshop_assignments a
             JOIN production_partners p ON p.id = a.partner_id
             WHERE a.order_id = ? ORDER BY a.assigned_at DESC, a.id DESC`,
            [orderId]
        );
        res.json({
            current: rows[0]
                ? {
                    id: rows[0].id,
                    partner_id: rows[0].partner_id,
                    business_name: rows[0].business_name,
                    partner_state_now: rows[0].verification_state,
                    partner_state_at_assignment: rows[0].partner_state_at_assignment,
                    assigned_by: rows[0].assigned_by,
                    assigned_at: rows[0].assigned_at,
                    unverified_ack: Number(rows[0].unverified_ack) === 1,
                    note: rows[0].note
                }
                : null,
            history: rows.map((row) => ({
                partner_id: row.partner_id,
                business_name: row.business_name,
                assigned_by: row.assigned_by,
                assigned_at: row.assigned_at,
                partner_state_at_assignment: row.partner_state_at_assignment,
                unverified_ack: Number(row.unverified_ack) === 1
            }))
        });
    } catch (err) {
        console.error('Order assignment read error:', err.message);
        res.status(500).json({ error: 'Could not read the assignment' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/admin/orders/:id/assignment', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const orderId = parseInt(req.params.id, 10);
        const partnerId = parseInt(req.body && req.body.partner_id, 10);
        if (!Number.isInteger(orderId)) return res.status(400).json({ error: 'An order id is required' });
        if (!Number.isInteger(partnerId)) return res.status(400).json({ error: 'Choose a workshop' });
        const acknowledge = req.body && (req.body.acknowledge_unverified === true || Number(req.body.acknowledge_unverified) === 1);
        const note = req.body && req.body.note ? String(req.body.note).slice(0, 500) : null;

        connection = await pool.getConnection();
        const [orders] = await connection.execute('SELECT id, order_id, status FROM orders WHERE id = ?', [orderId]);
        if (orders.length === 0) return res.status(404).json({ error: 'Order not found' });
        if (String(orders[0].status) === 'cancelled') {
            return res.status(409).json({ error: 'This order is cancelled; there is nothing to make' });
        }
        const [partners] = await connection.execute('SELECT * FROM production_partners WHERE id = ?', [partnerId]);
        if (partners.length === 0) return res.status(404).json({ error: 'Workshop not found' });
        const partner = partners[0];

        if (partner.verification_state !== 'verified' && !acknowledge) {
            return res.status(409).json({
                error: partner.business_name + ' has not been verified. Call them first, or confirm on the record that you are attaching an unverified workshop.',
                needs_acknowledgement: true,
                partner_state: partner.verification_state
            });
        }

        await connection.execute(
            `INSERT INTO order_workshop_assignments (order_id, partner_id, assigned_by, assigned_at, partner_state_at_assignment, unverified_ack, note)
             VALUES (?, ?, ?, NOW(), ?, ?, ?)`,
            [orderId, partnerId, req.user.email, partner.verification_state, partner.verification_state === 'verified' ? 0 : 1, note]
        );
        res.json({
            success: true,
            assignment: {
                order_id: orderId,
                partner_id: partnerId,
                business_name: partner.business_name,
                assigned_by: req.user.email,
                partner_state_at_assignment: partner.verification_state,
                unverified_ack: partner.verification_state !== 'verified'
            }
        });
    } catch (err) {
        console.error('Order assignment error:', err.message);
        res.status(500).json({ error: 'Could not record the assignment' });
    } finally {
        if (connection) connection.release();
    }
});

// Capacity as a number, with where it came from. A workshop that was never called has no
// capacity here: an empty field is honest, a guess is not.
router.put('/admin/production-partners/:id/capacity', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const partnerId = parseInt(req.params.id, 10);
        if (!Number.isInteger(partnerId)) return res.status(400).json({ error: 'Unknown workshop' });
        const pieces = req.body && req.body.capacity_pieces_month !== undefined && req.body.capacity_pieces_month !== null && req.body.capacity_pieces_month !== ''
            ? Number(req.body.capacity_pieces_month) : null;
        const days = req.body && req.body.turnaround_days !== undefined && req.body.turnaround_days !== null && req.body.turnaround_days !== ''
            ? Number(req.body.turnaround_days) : null;
        const source = String((req.body && req.body.source) || '').trim().slice(0, 500);
        if (pieces !== null && (!Number.isFinite(pieces) || pieces < 0 || pieces > 100000)) {
            return res.status(400).json({ error: 'Pieces a month has to be a whole number' });
        }
        if (days !== null && (!Number.isFinite(days) || days < 0 || days > 3650)) {
            return res.status(400).json({ error: 'Turnaround in days has to be a whole number' });
        }
        if ((pieces !== null || days !== null) && !source) {
            return res.status(400).json({ error: 'Say where the number came from: who told you, and when' });
        }
        const [rows] = await connection.execute('SELECT id, business_name FROM production_partners WHERE id = ?', [partnerId]);
        if (!rows[0]) return res.status(404).json({ error: 'Workshop not found' });
        await connection.execute(
            `UPDATE production_partners
             SET capacity_pieces_month = ?, turnaround_days = ?, capacity_source = ?,
                 capacity_recorded_by = ?, capacity_recorded_at = NOW()
             WHERE id = ?`,
            [pieces === null ? null : Math.round(pieces), days === null ? null : Math.round(days), source || null, req.user.email, partnerId]
        );
        res.json({
            success: true,
            partner_id: partnerId,
            capacity_pieces_month: pieces === null ? null : Math.round(pieces),
            turnaround_days: days === null ? null : Math.round(days),
            capacity_source: source || null,
            recorded_by: req.user.email
        });
    } catch (err) {
        console.error('Partner capacity error:', err.message);
        res.status(500).json({ error: 'Could not save the capacity' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = {
    router,
    ensureSchemaOnce,
    schemaReport,
    SEED
};
