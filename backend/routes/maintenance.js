// One-off, admin-only data repairs that cannot wait for a manual database session.
//
// Each one is idempotent: running it twice changes nothing the second time and
// reports zero rows. Counts only are returned. The rows themselves are never
// echoed, because the whole point of the first repair is that they contain a
// customer's address.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

// Some early order items were written as "<piece> @ <customer address>". A designer
// reads the piece name, so the address is removed from the stored row rather than
// only hidden at the edge.
router.post('/admin/maintenance/scrub-order-item-names', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [before] = await connection.execute(
            "SELECT COUNT(*) AS n FROM order_items WHERE product_name LIKE '% @ %'"
        );
        const [items] = await connection.execute(
            "UPDATE order_items SET product_name = TRIM(SUBSTRING_INDEX(product_name, ' @ ', 1)) WHERE product_name LIKE '% @ %'"
        );
        let agreements = 0;
        try {
            const [agreementRows] = await connection.execute(
                "UPDATE order_agreements SET design_name = TRIM(SUBSTRING_INDEX(design_name, ' @ ', 1)) WHERE design_name LIKE '% @ %'"
            );
            agreements = agreementRows.affectedRows || 0;
        } catch (err) {
            // The table may not exist on a deployment that has not run that guard.
            agreements = 0;
        }
        const [after] = await connection.execute(
            "SELECT COUNT(*) AS n FROM order_items WHERE product_name LIKE '% @ %'"
        );
        res.json({
            success: true,
            order_items_matched: Number(before[0].n) || 0,
            order_items_changed: items.affectedRows || 0,
            agreements_changed: agreements,
            remaining_with_address: Number(after[0].n) || 0
        });
    } catch (err) {
        console.error('Scrub order item names error:', err.message);
        res.status(500).json({ error: 'Could not clean the order item names' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router };
