// The money split on an order: what the customer paid, what the workshop charges, what
// the designer is owed and what LUMINA keeps.
//
// The making cost is recorded here, per piece, because nothing on the order carried it
// before and the split cannot be computed without it. It is nullable on purpose: a
// piece with no recorded cost reports no split rather than a flattering guess.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const commission = require('../lib/commission');

let schemaPromise = null;

function ensureColumn() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            const connection = await pool.getConnection();
            try {
                const [columns] = await connection.execute('SHOW COLUMNS FROM `order_items`');
                const present = columns.map((row) => row.Field);
                if (!present.includes('making_cost')) {
                    await connection.execute('ALTER TABLE `order_items` ADD COLUMN `making_cost` DECIMAL(10,2) DEFAULT NULL');
                }
                return true;
            } catch (err) {
                schemaPromise = null;
                throw err;
            } finally {
                connection.release();
            }
        })();
    }
    return schemaPromise;
}

function itemsFor(orderId) {
    return pool.execute(
        'SELECT id, order_id, product_name, price, quantity, making_cost FROM order_items WHERE order_id = ? ORDER BY id ASC',
        [orderId]
    ).then(([rows]) => rows);
}

router.get('/admin/orders/:id/money', requireAuth, requireAdmin, async (req, res) => {
    try {
        await ensureColumn();
        const [orders] = await pool.execute('SELECT id, order_id, total_amount FROM orders WHERE id = ?', [req.params.id]);
        if (!orders.length) return res.status(404).json({ error: 'No such order' });
        const items = await itemsFor(req.params.id);
        const split = commission.splitOrder(items, process.env);
        res.json({
            order: { id: orders[0].id, order_id: orders[0].order_id, total_amount: Number(orders[0].total_amount) || 0 },
            split: split
        });
    } catch (err) {
        console.error('Commission read error:', err.message);
        res.status(500).json({ error: 'Could not read the split' });
    }
});

router.put('/admin/orders/:id/items/:itemId/making-cost', requireAuth, requireAdmin, async (req, res) => {
    try {
        await ensureColumn();
        const raw = req.body ? req.body.making_cost : null;
        let value = null;
        if (raw !== null && raw !== undefined && raw !== '') {
            const number = Number(raw);
            if (!Number.isFinite(number) || number < 0) {
                return res.status(400).json({ error: 'A making cost is a number of pounds, zero or more.' });
            }
            value = commission.round2(number);
        }
        const [result] = await pool.execute(
            'UPDATE order_items SET making_cost = ? WHERE id = ? AND order_id = ?',
            [value, req.params.itemId, req.params.id]
        );
        if (!Number(result.affectedRows)) return res.status(404).json({ error: 'No such piece on that order' });
        const items = await itemsFor(req.params.id);
        res.json({ saved: true, making_cost: value, split: commission.splitOrder(items, process.env) });
    } catch (err) {
        console.error('Commission write error:', err.message);
        res.status(500).json({ error: 'Could not record the making cost' });
    }
});

module.exports = { router, ensureColumn };
