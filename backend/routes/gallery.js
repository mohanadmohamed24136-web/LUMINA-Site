// The gallery of finished pieces.
//
// A piece appears here only when three things are true: the order it came from was
// delivered, the customer who received it said yes to showing it, and an
// administrator approved it. Nobody else can make a piece visible: not the
// designer, not another customer. The customer's answer starts as "not asked yet",
// and anything that is not a clear yes counts as no.
//
// There are no comments and no posting. A piece is a delivered order line; its
// photo is the listing's own photo.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const CONSENT = ['unasked', 'yes', 'no'];
const REVIEW = ['pending', 'approved', 'rejected'];

let schemaRun = null;

// Memoised, and never throws into a route: a failure is logged and retried on the
// next request rather than taking the whole API down.
function ensureSchema() {
    if (schemaRun) return schemaRun;
    schemaRun = (async () => {
        await pool.execute(`CREATE TABLE IF NOT EXISTS gallery_pieces (
            id INT AUTO_INCREMENT PRIMARY KEY,
            order_item_id INT NOT NULL,
            product_id INT NOT NULL,
            customer_email VARCHAR(255) NOT NULL,
            consent VARCHAR(20) NOT NULL DEFAULT 'unasked',
            consent_at DATETIME NULL,
            review VARCHAR(20) NOT NULL DEFAULT 'pending',
            reviewed_at DATETIME NULL,
            delivered_at DATETIME NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_order_item (order_item_id),
            KEY idx_visible (consent, review)
        )`);
    })().catch((err) => {
        schemaRun = null;
        throw err;
    });
    return schemaRun;
}

async function withSchema(res, fn) {
    try {
        await ensureSchema();
        await fn();
    } catch (err) {
        console.error('Gallery error:', err);
        res.status(500).json({ error: 'The gallery could not be loaded. Please try again.' });
    }
}

// What a visitor may see about a piece: the photo, the name, the designer by name
// and id, and the month it was delivered. Never the customer, never an address.
const PUBLIC_SQL = `
    SELECT g.id, g.delivered_at, p.id AS product_id, p.name, p.img, p.product_type, p.status AS product_status,
           p.isSold, p.quantity, u.id AS designer_id, u.username AS designer_name
    FROM gallery_pieces g
    JOIN products p ON p.id = g.product_id
    JOIN users u ON u.email = p.designerEmail AND u.role = 'designer'
    WHERE g.consent = 'yes' AND g.review = 'approved' AND p.status = 'approved'`;

function shapePublic(row) {
    // A piece can be requested again only while its listing is still on sale.
    const available = row.product_status === 'approved' && !Number(row.isSold) && Number(row.quantity) !== 0;
    return {
        id: row.id,
        name: row.name,
        img: row.img,
        made_to_measure: row.product_type === 'made_to_measure',
        delivered_at: row.delivered_at,
        designer: { id: row.designer_id, name: row.designer_name },
        // The listing to open for "request something like this". When the original is
        // gone or sold out, the page sends the visitor to the designer instead.
        request_product_id: available ? row.product_id : null
    };
}

router.get('/gallery', async (req, res) => {
    await withSchema(res, async () => {
        const designerId = req.query.designer ? parseInt(req.query.designer, 10) : null;
        if (req.query.designer && !Number.isInteger(designerId)) {
            return res.status(400).json({ error: 'A designer id is required' });
        }
        const [rows] = await pool.execute(
            PUBLIC_SQL + (designerId ? ' AND u.id = ?' : '') + ' ORDER BY g.delivered_at DESC, g.id DESC LIMIT 60',
            designerId ? [designerId] : []
        );
        res.json(rows.map(shapePublic));
    });
});

// The signed-in customer's own delivered pieces and their answers. Rows are made
// here, the first time a customer looks after delivery, so the question is asked
// once and the default is "not shown".
router.get('/gallery/mine', requireAuth, async (req, res) => {
    await withSchema(res, async () => {
        await pool.execute(
            `INSERT IGNORE INTO gallery_pieces (order_item_id, product_id, customer_email, delivered_at)
             SELECT oi.id, oi.product_id, o.user_email, o.created_at
             FROM order_items oi JOIN orders o ON o.id = oi.order_id
             JOIN products p ON p.id = oi.product_id
             WHERE o.user_email = ? AND o.status = 'delivered' AND oi.product_id IS NOT NULL`,
            [req.user.email]
        );
        const [rows] = await pool.execute(
            `SELECT g.id, g.consent, g.review, g.delivered_at, p.name, p.img, u.username AS designer_name
             FROM gallery_pieces g
             JOIN products p ON p.id = g.product_id
             LEFT JOIN users u ON u.email = p.designerEmail
             WHERE g.customer_email = ? ORDER BY g.delivered_at DESC, g.id DESC`,
            [req.user.email]
        );
        res.json(rows.map((r) => ({
            id: r.id,
            name: r.name,
            img: r.img,
            designer_name: r.designer_name,
            delivered_at: r.delivered_at,
            consent: r.consent,
            // What the customer is told: shown only once it is both agreed and approved.
            shown: r.consent === 'yes' && r.review === 'approved',
            waiting_review: r.consent === 'yes' && r.review === 'pending'
        })));
    });
});

// Only the customer the order belongs to can answer, and the answer can be changed
// at any time: saying no takes the piece off the gallery straight away.
router.put('/gallery/mine/:id/consent', requireAuth, async (req, res) => {
    await withSchema(res, async () => {
        const id = parseInt(req.params.id, 10);
        const answer = req.body && req.body.consent;
        if (!Number.isInteger(id) || !['yes', 'no'].includes(answer)) {
            return res.status(400).json({ error: 'Answer yes or no.' });
        }
        const [result] = await pool.execute(
            // A fresh yes after a no goes back to review, so an old approval never revives.
            "UPDATE gallery_pieces SET review = IF(? = 'yes' AND consent <> 'yes', 'pending', review), consent = ?, consent_at = NOW() WHERE id = ? AND customer_email = ?",
            [answer, answer, id, req.user.email]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Piece not found' });
        res.json({ success: true, consent: answer });
    });
});

// Administrator review. Approving needs the customer's yes first.
router.get('/admin/gallery', requireAdmin, async (req, res) => {
    await withSchema(res, async () => {
        const [rows] = await pool.execute(
            `SELECT g.id, g.consent, g.review, g.delivered_at, g.consent_at, p.name, p.img, u.username AS designer_name
             FROM gallery_pieces g
             JOIN products p ON p.id = g.product_id
             LEFT JOIN users u ON u.email = p.designerEmail
             ORDER BY (g.consent = 'yes' AND g.review = 'pending') DESC, g.id DESC LIMIT 200`
        );
        res.json(rows);
    });
});

router.put('/admin/gallery/:id/review', requireAdmin, async (req, res) => {
    await withSchema(res, async () => {
        const id = parseInt(req.params.id, 10);
        const review = req.body && req.body.review;
        if (!Number.isInteger(id) || !REVIEW.includes(review) || review === 'pending') {
            return res.status(400).json({ error: 'Choose approved or rejected.' });
        }
        const [rows] = await pool.execute('SELECT consent FROM gallery_pieces WHERE id = ?', [id]);
        if (!rows.length) return res.status(404).json({ error: 'Piece not found' });
        if (review === 'approved' && rows[0].consent !== 'yes') {
            return res.status(409).json({ error: 'The customer has not said yes, so this piece cannot be shown.' });
        }
        await pool.execute('UPDATE gallery_pieces SET review = ?, reviewed_at = NOW() WHERE id = ?', [review, id]);
        res.json({ success: true, review });
    });
});

module.exports = { router, ensureSchema, CONSENT };
