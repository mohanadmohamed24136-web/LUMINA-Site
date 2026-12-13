// The quality passport: one record per garment, assembled from rows that already exist.
//
// Nothing here is invented. Each line names the table it came from, and a line with no
// row behind it is missing rather than pending. The customer route returns the same
// record in plain sentences, with the missing parts listed as missing.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const intel = require('../lib/production-intel');

function parseJson(value, fallback) {
    if (!value) return fallback;
    if (typeof value === 'object') return value;
    try { return JSON.parse(value); } catch (err) { return fallback; }
}

// Everything the checklist reads, in one place, so the admin view and the customer view
// cannot drift apart.
async function assemble(connection, itemId) {
    const [items] = await connection.execute(
        `SELECT i.*, o.status AS order_status, o.order_id AS order_code, o.delivered_at, o.created_at AS order_created_at,
                p.name AS product_name, p.img AS product_img, p.lead_time_days
         FROM order_items i
         JOIN orders o ON o.id = i.order_id
         LEFT JOIN products p ON p.id = i.product_id
         WHERE i.id = ?`,
        [itemId]
    );
    const item = items[0];
    if (!item) return null;

    const [specs] = await connection.execute('SELECT * FROM design_specs WHERE product_id = ?', [item.product_id]);
    const spec = specs[0] || null;
    let approvals = [];
    if (spec) {
        const [rows] = await connection.execute('SELECT * FROM design_spec_approvals WHERE spec_id = ?', [spec.id]);
        approvals = rows;
    }
    const [snapshots] = await connection.execute('SELECT * FROM measurement_snapshots WHERE order_item_id = ?', [itemId]);
    const snapshot = snapshots[0] || null;
    let versions = [];
    if (snapshot) {
        const [rows] = await connection.execute('SELECT version, values_json FROM measurement_versions WHERE profile_id = ?', [snapshot.profile_id]);
        versions = rows;
    }
    const [checks] = await connection.execute('SELECT * FROM garment_checks WHERE order_item_id = ?', [itemId]);
    const check = checks[0] || null;
    const [cases] = await connection.execute('SELECT * FROM fit_cases WHERE order_item_id = ? ORDER BY id ASC', [itemId]);
    const [events] = await connection.execute('SELECT * FROM order_stage_events WHERE order_item_id = ? ORDER BY id ASC', [itemId]);
    const [estimates] = await connection.execute('SELECT * FROM order_estimates WHERE order_item_id = ?', [itemId]);
    const estimate = estimates[0] || null;
    let material = null;
    if (estimate && estimate.material_id) {
        const [rows] = await connection.execute('SELECT * FROM materials WHERE id = ?', [estimate.material_id]);
        material = rows[0] || (estimate.material_name ? { name: estimate.material_name } : null);
    } else if (estimate && estimate.material_name) {
        material = { name: estimate.material_name };
    }

    const record = intel.qualityChecklist({
        item: item,
        order: { status: item.order_status, delivered_at: item.delivered_at },
        spec: spec,
        specApprovals: approvals,
        snapshot: snapshot,
        versions: versions,
        check: check,
        cases: cases,
        events: events,
        material: material
    });

    return {
        item: {
            id: item.id,
            order_id: item.order_id,
            order_code: item.order_code,
            product_name: item.product_name,
            product_img: item.product_img,
            stage: item.production_stage || 'not started',
            size: item.selected_size || null,
            colour: item.selected_color || null,
            designer_email: item.designerEmail || null
        },
        record: record,
        summary: intel.qualitySummary(record),
        trail: events.map((e) => ({ from: e.from_stage, to: e.to_stage, by: e.actor_email, role: e.actor_role, note: e.note, at: e.created_at })),
        inspection: check ? {
            passed: Number(check.passed) === 1,
            tolerance_cm: check.tolerance_cm === null ? null : Number(check.tolerance_cm),
            measured_by: check.measured_by,
            measured_at: check.measured_at,
            note: check.note,
            values: parseJson(check.values_json, null)
        } : null,
        cases: cases.map((c) => ({ kind: c.kind, status: c.status, reason: c.reason, cost_egp: c.cost_egp === null ? null : Number(c.cost_egp), opened_at: c.opened_at, resolved_at: c.resolved_at }))
    };
}

async function loadForViewer(connection, req, res, itemId) {
    const [items] = await connection.execute(
        'SELECT i.id, i.designerEmail, o.user_email FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.id = ?',
        [itemId]
    );
    const row = items[0];
    if (!row) { res.status(404).json({ error: 'Piece not found' }); return false; }
    const email = String(req.user.email || '').toLowerCase();
    const isOwner = String(row.user_email || '').toLowerCase() === email;
    const isDesigner = String(row.designerEmail || '').toLowerCase() === email;
    if (!isOwner && !isDesigner && req.user.role !== 'admin') {
        res.status(404).json({ error: 'Piece not found' });
        return false;
    }
    return true;
}

router.get('/quality/order-items/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const itemId = Number(req.params.id);
        if (!Number.isFinite(itemId)) return res.status(400).json({ error: 'Unknown piece' });
        if (!(await loadForViewer(connection, req, res, itemId))) return;
        const passport = await assemble(connection, itemId);
        if (!passport) return res.status(404).json({ error: 'Piece not found' });
        res.json({ passport: passport });
    } catch (err) {
        console.error('Quality passport error:', err.message);
        res.status(500).json({ error: 'Could not read the quality record' });
    } finally {
        if (connection) connection.release();
    }
});

// The customer's own view: the same facts as sentences, and the gaps named as gaps.
router.get('/quality/order-items/:id/summary', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const itemId = Number(req.params.id);
        if (!Number.isFinite(itemId)) return res.status(400).json({ error: 'Unknown piece' });
        if (!(await loadForViewer(connection, req, res, itemId))) return;
        const passport = await assemble(connection, itemId);
        if (!passport) return res.status(404).json({ error: 'Piece not found' });
        res.json({
            piece: passport.item.product_name,
            complete: passport.summary.complete,
            sentences: passport.summary.sentences,
            missing: passport.record.missing
        });
    } catch (err) {
        console.error('Quality summary error:', err.message);
        res.status(500).json({ error: 'Could not read the summary' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router };
