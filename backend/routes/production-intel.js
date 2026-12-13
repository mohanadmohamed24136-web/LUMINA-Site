// Production monitoring and partner recommendation.
//
// Monitoring lists what is going wrong with the next thing to do about it, built from
// stage records, promises and approvals that exist. The recommendation ranks partners on
// what is recorded, says why each one is suggested, and never assigns anything: the admin
// keeps that call.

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

router.get('/admin/production/monitoring', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT i.id, i.production_stage, i.product_id, i.order_id, o.order_id AS order_code, o.created_at AS order_created_at,
                    o.status AS order_status, p.name AS product_name, p.lead_time_days,
                    e.material_name, a.partner_id
             FROM order_items i
             JOIN orders o ON o.id = i.order_id
             LEFT JOIN products p ON p.id = i.product_id
             LEFT JOIN order_estimates e ON e.order_item_id = i.id
             LEFT JOIN order_workshop_assignments a ON a.order_id = i.order_id
             WHERE o.status <> 'cancelled'`
        );

        // Specifications and their approvals, so an unapproved version is a fact rather
        // than a guess about which version is current.
        const productIds = Array.from(new Set(rows.map((r) => Number(r.product_id)).filter(Boolean)));
        const specByProduct = {};
        if (productIds.length) {
            const placeholders = productIds.map(() => '?').join(',');
            const [specs] = await connection.execute(
                'SELECT id, product_id, current_version, status FROM design_specs WHERE product_id IN (' + placeholders + ')',
                productIds
            );
            const specIds = specs.map((s) => s.id);
            let approvals = [];
            if (specIds.length) {
                const marks = specIds.map(() => '?').join(',');
                const [rows2] = await connection.execute(
                    'SELECT spec_id, spec_version, user_email FROM design_spec_approvals WHERE spec_id IN (' + marks + ')',
                    specIds
                );
                approvals = rows2;
            }
            for (const spec of specs) {
                const approved = approvals.some((a) => Number(a.spec_id) === Number(spec.id) && Number(a.spec_version) === Number(spec.current_version));
                specByProduct[spec.product_id] = { current_version: spec.current_version, approved_current: approved };
            }
        }

        const openByPartner = {};
        for (const row of rows) {
            if (row.partner_id && String(row.production_stage || '') !== 'delivery') {
                openByPartner[row.partner_id] = (openByPartner[row.partner_id] || 0) + 1;
            }
        }

        const prepared = rows.map((row) => {
            const spec = specByProduct[row.product_id] || null;
            const promised = row.lead_time_days && row.order_created_at
                ? new Date(new Date(row.order_created_at).getTime() + Number(row.lead_time_days) * 86400000)
                : null;
            return Object.assign({}, row, {
                promised_by: promised,
                spec_current_version: spec ? spec.current_version : null,
                spec_approved_current: spec ? spec.approved_current : false
            });
        });

        // The order each item belongs to, so the console can open the order from the watch
        // list instead of making the admin hunt for it.
        const orderByItem = {};
        for (const row of rows) orderByItem[row.id] = row.order_id;
        const items = intel.monitoringItems({ items: prepared, now: new Date(), openByPartner: openByPartner })
            .map((item) => Object.assign({}, item, { order_id: orderByItem[item.item_id] || null }));
        res.json({
            count: items.length,
            high: items.filter((i) => i.severity === 'high').length,
            items: items,
            note: 'Each item comes from a row: a missing material on the estimate or the tech pack, a promised date from the listing lead time, an approval that does not cover the current version, or a partner holding more open pieces than the limit.'
        });
    } catch (err) {
        console.error('Monitoring error:', err.message);
        res.status(500).json({ error: 'Could not read the production state' });
    } finally {
        if (connection) connection.release();
    }
});

// Recommendations for one piece. Read-only: nothing is assigned here, by design.
router.get('/admin/production/recommend/:itemId', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const itemId = Number(req.params.itemId);
        if (!Number.isFinite(itemId)) return res.status(400).json({ error: 'Unknown piece' });
        const [items] = await connection.execute(
            `SELECT i.id, i.product_id, p.name AS product_name, p.product_type, o.shipping_address
             FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN products p ON p.id = i.product_id
             WHERE i.id = ?`,
            [itemId]
        );
        const item = items[0];
        if (!item) return res.status(404).json({ error: 'Piece not found' });

        const [partners] = await connection.execute('SELECT * FROM production_partners ORDER BY id ASC');
        const [assignments] = await connection.execute(
            `SELECT a.partner_id, COUNT(*) AS open_pieces
             FROM order_workshop_assignments a JOIN orders o ON o.id = a.order_id
             WHERE o.status <> 'cancelled' GROUP BY a.partner_id`
        );
        const openByPartner = {};
        for (const row of assignments) openByPartner[row.partner_id] = Number(row.open_pieces);

        // Completed pieces and measured completion times, from stage records rather than
        // from a number somebody typed into the partner record.
        const [completed] = await connection.execute(
            `SELECT a.partner_id, COUNT(*) AS pieces, AVG(TIMESTAMPDIFF(DAY, o.created_at, ev.created_at)) AS avg_days
             FROM order_workshop_assignments a
             JOIN orders o ON o.id = a.order_id
             JOIN order_stage_events ev ON ev.order_id = a.order_id AND ev.to_stage = 'delivery'
             GROUP BY a.partner_id`
        );
        const history = {};
        for (const row of completed) history[row.partner_id] = { pieces: Number(row.pieces), avg_days: row.avg_days === null ? null : Math.round(Number(row.avg_days) * 10) / 10 };

        // On time against the promised date, and defect cases, measured from the records
        // rather than typed into the partner row.
        const [delivery] = await connection.execute(
            `SELECT a.partner_id,
                    SUM(CASE WHEN d.delivered_at IS NULL OR p.lead_time_days IS NULL THEN 0
                             WHEN d.delivered_at <= DATE_ADD(o.created_at, INTERVAL p.lead_time_days DAY) THEN 1 ELSE 0 END) AS on_time,
                    SUM(CASE WHEN d.delivered_at IS NULL OR p.lead_time_days IS NULL THEN 0
                             WHEN d.delivered_at > DATE_ADD(o.created_at, INTERVAL p.lead_time_days DAY) THEN 1 ELSE 0 END) AS late
             FROM order_workshop_assignments a
             JOIN orders o ON o.id = a.order_id AND o.status <> 'cancelled'
             LEFT JOIN (SELECT order_id, MIN(created_at) AS delivered_at FROM order_stage_events WHERE to_stage = 'delivery' GROUP BY order_id) d
                    ON d.order_id = a.order_id
             LEFT JOIN (SELECT i.order_id, MAX(pr.lead_time_days) AS lead_time_days FROM order_items i
                        JOIN products pr ON pr.id = i.product_id GROUP BY i.order_id) p
                    ON p.order_id = a.order_id
             GROUP BY a.partner_id`
        );
        const onTime = {};
        for (const row of delivery) onTime[row.partner_id] = { on_time: Number(row.on_time || 0), late: Number(row.late || 0) };
        const [defectRows] = await connection.execute(
            `SELECT a.partner_id, COUNT(*) AS n
             FROM fit_cases c
             JOIN order_items i ON i.id = c.order_item_id
             JOIN order_workshop_assignments a ON a.order_id = i.order_id
             WHERE c.kind IN ('defect', 'repair')
             GROUP BY a.partner_id`
        );
        const defects = {};
        for (const row of defectRows) defects[row.partner_id] = Number(row.n);

        const enriched = partners.map((p) => Object.assign({}, p, {
            open_pieces: openByPartner[p.id] || 0,
            completed_pieces: history[p.id] ? history[p.id].pieces : 0,
            avg_completion_days: history[p.id] ? history[p.id].avg_days : null,
            capacity_pieces_month: p.capacity_pieces_month === null || p.capacity_pieces_month === undefined ? null : Number(p.capacity_pieces_month),
            on_time_pieces: onTime[p.id] ? onTime[p.id].on_time : 0,
            late_pieces: onTime[p.id] ? onTime[p.id].late : 0,
            defect_cases: defects[p.id] || 0
        }));

        // The garment type comes from the tech pack when there is one, because that is the
        // only record of what the piece actually is. Without it, the listing type is a
        // coarse proxy and the note says so.
        const [specs] = await connection.execute(
            'SELECT garment_type FROM design_specs WHERE product_id = ? ORDER BY id DESC LIMIT 1',
            [item.product_id]
        );
        const specGarment = specs[0] && specs[0].garment_type ? String(specs[0].garment_type) : null;
        const garment = specGarment || (String(item.product_type || '') === 'made_to_measure' ? 'tailoring' : 'garment');
        const result = intel.rankPartners(enriched, {
            garment_category: garment,
            location: String(item.shipping_address || '').split(',').slice(-1)[0].trim()
        });
        res.json({
            piece: { id: item.id, product_name: item.product_name, garment_type: garment, garment_type_source: specGarment ? 'tech pack' : 'listing type, because no tech pack is recorded' },
            recommendations: result.ranked.slice(0, 5),
            note: result.note,
            caveat: 'This is a suggestion with reasons attached. Assigning the piece is the admin call and is not done here.'
        });
    } catch (err) {
        console.error('Recommendation error:', err.message);
        res.status(500).json({ error: 'Could not build the recommendation' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router };
