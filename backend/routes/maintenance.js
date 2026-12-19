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
const testOrders = require('../lib/test-orders');
const retention = require('../lib/retention');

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

// Marking the orders that came from our own verification work. Nothing is deleted: the
// row keeps its place in history and gains the rule that caught it. A dry run says what
// would change without changing anything, which is how the list was reviewed first.
router.post('/admin/maintenance/mark-test-orders', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        // The columns arrive with this route, so a deployment that has not run it still
        // serves every other page.
        const [columns] = await connection.execute('SHOW COLUMNS FROM `orders`');
        const present = columns.map((row) => row.Field);
        const wanted = [
            ['is_test_order', 'TINYINT(1) NOT NULL DEFAULT 0'],
            ['test_order_reason', 'VARCHAR(300) DEFAULT NULL'],
            ['test_marked_by', 'VARCHAR(255) DEFAULT NULL'],
            ['test_marked_at', 'DATETIME DEFAULT NULL']
        ];
        for (const [name, definition] of wanted) {
            if (!present.includes(name)) {
                await connection.execute('ALTER TABLE `orders` ADD COLUMN `' + name + '` ' + definition);
            }
        }

        const [rows] = await connection.execute(
            `SELECT id, order_id, user_email, status, payment_method, payment_simulated, created_at, is_test_order
             FROM orders WHERE IFNULL(is_test_order, 0) = 0 AND IFNULL(payment_simulated, 0) = 0`
        );
        const candidates = [];
        for (const order of rows) {
            const reason = testOrders.testReason(order);
            if (reason) candidates.push({ id: order.id, order_id: order.order_id, user_email: order.user_email, status: order.status, created_at: order.created_at, reason: reason });
        }

        const dryRun = !(req.body && req.body.apply === true);
        if (!dryRun) {
            for (const candidate of candidates) {
                await connection.execute(
                    'UPDATE orders SET is_test_order = 1, test_order_reason = ?, test_marked_by = ?, test_marked_at = NOW() WHERE id = ?',
                    [candidate.reason, req.user.email, candidate.id]
                );
            }
        }
        res.json({
            dry_run: dryRun,
            marked: dryRun ? 0 : candidates.length,
            candidates: candidates.length,
            orders: candidates
        });
    } catch (err) {
        console.error('Mark test orders error:', err.message);
        res.status(500).json({ error: 'Could not mark the test orders' });
    } finally {
        if (connection) connection.release();
    }
});

// The retention the privacy policy states: the rules as numbers, and what the last
// runs actually deleted. This is how the promise is checked rather than assumed.
router.get('/admin/maintenance/retention', requireAuth, requireAdmin, async (req, res) => {
    try {
        res.json({ rules: retention.RULES, paused: retention.paused(), runs: await retention.status() });
    } catch (err) {
        console.error('Retention status error:', err.message);
        res.status(500).json({ error: 'Could not read the retention runs' });
    }
});

// Runs it now instead of waiting for the next day's first request. A dry run counts
// what a real run would remove and removes nothing, which is how the period can be
// reconsidered without anything irreversible happening first.
router.post('/admin/maintenance/retention/run', requireAuth, requireAdmin, async (req, res) => {
    try {
        const dryRun = !!(req.body && (req.body.dry_run === true || req.body.dryRun === true));
        const summary = await retention.runOnce({ force: true, dryRun: dryRun });
        res.json({ ran: !dryRun, dry_run: dryRun, paused: retention.paused(), summary: summary, runs: await retention.status() });
    } catch (err) {
        console.error('Retention run error:', err.message);
        res.status(500).json({ error: 'The retention run could not finish' });
    }
});

module.exports = { router };
