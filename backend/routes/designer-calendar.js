// A designer's own calendar and their own numbers, from the rows that exist.
//
// The calendar shows what the shop promised: the order date plus the lead time on the
// listing, where the piece has got to, and when that changed. It does not show
// milestones nobody recorded. The numbers follow the same rule the analytics screen
// does: a rate appears only when there is enough behind it, and until then the screen
// says how many records there are instead.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const insight = require('../lib/designer-insight');

router.get('/designer/calendar', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const email = String(req.user.email || '').toLowerCase();
        const [rows] = await connection.execute(
            `SELECT i.id, i.order_id, i.production_stage, i.stage_updated_at, i.product_id,
                    o.created_at AS order_created_at, o.status AS order_status, o.user_email AS customer_email,
                    p.title, p.product_name, p.lead_time_days
             FROM order_items i
             JOIN orders o ON o.id = i.order_id
             LEFT JOIN products p ON p.id = i.product_id
             WHERE LOWER(i.designerEmail) = ? AND o.status <> 'cancelled'
             ORDER BY o.created_at ASC`,
            [email]
        );
        const now = new Date();
        const entries = rows.map((row) => insight.calendarEntry(row, now));
        const upcoming = entries.filter((e) => !e.delivered && e.days_left !== null).sort((a, b) => a.days_left - b.days_left);
        res.json({
            entries,
            upcoming: upcoming.slice(0, 12),
            late: entries.filter((e) => e.late).length,
            in_progress: entries.filter((e) => !e.delivered).length,
            note: 'A deadline here is the order date plus the lead time on the listing. It is the promise the shop made, not a date anyone renegotiated.'
        });
    } catch (err) {
        console.error('Designer calendar error:', err.message);
        res.status(500).json({ error: 'Could not read your calendar' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/designer/performance', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const email = String(req.user.email || '').toLowerCase();

        const [items] = await connection.execute(
            `SELECT i.id, i.product_id, i.production_stage, i.stage_updated_at,
                    o.created_at AS order_created_at, o.status AS order_status, p.lead_time_days
             FROM order_items i
             JOIN orders o ON o.id = i.order_id
             LEFT JOIN products p ON p.id = i.product_id
             WHERE LOWER(i.designerEmail) = ?`,
            [email]
        );

        const delivered = items.filter((row) => String(row.production_stage || '') === 'delivery');
        let onTimeCount = 0;
        let onTimeConsidered = 0;
        for (const row of delivered) {
            const promised = insight.promisedDate(row.order_created_at, row.lead_time_days);
            if (!promised || !row.stage_updated_at) continue;
            onTimeConsidered += 1;
            if (new Date(row.stage_updated_at).getTime() <= promised.getTime()) onTimeCount += 1;
        }

        const [quotes] = await connection.execute(
            `SELECT q.id, q.accepted_revision_id FROM quotations q WHERE LOWER(q.designer_email) = ?`,
            [email]
        );
        const accepted = quotes.filter((q) => q.accepted_revision_id !== null && q.accepted_revision_id !== undefined).length;

        const productIds = Array.from(new Set(items.map((row) => Number(row.product_id)).filter((id) => Number.isFinite(id) && id > 0)));
        let ratings = [];
        if (productIds.length) {
            const placeholders = productIds.map(() => '?').join(',');
            const [rows] = await connection.execute(
                'SELECT rating FROM feedbacks WHERE product_id IN (' + placeholders + ')',
                productIds
            );
            ratings = rows.map((row) => row.rating);
        }

        const cancelledOrders = new Set(items.filter((row) => String(row.order_status) === 'cancelled').map((row) => row.id));

        res.json({
            acceptance: Object.assign({ label: 'Quotations accepted' }, insight.rate(accepted, quotes.length)),
            on_time: Object.assign({ label: 'Delivered on the promised date' }, insight.rate(onTimeCount, onTimeConsidered)),
            quality: Object.assign({ label: 'Customer ratings' }, insight.average(ratings)),
            alterations: { label: 'Alterations requested', value: null, numerator: 0, denominator: 0, enough: false, note: 'Not recorded yet: nothing in the system asks a customer whether a piece needed altering' },
            cancellations: Object.assign({ label: 'Orders cancelled with your pieces in them' }, insight.rate(cancelledOrders.size, items.length)),
            sample_floor: insight.MIN_SAMPLE,
            note: 'A rate appears once there are at least ' + insight.MIN_SAMPLE + ' records behind it. Until then the count is shown and no number is.'
        });
    } catch (err) {
        console.error('Designer performance error:', err.message);
        res.status(500).json({ error: 'Could not read your numbers' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router };
