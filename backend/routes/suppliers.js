// Suppliers as records of their own: who they are, how to reach them, what they have
// quoted over time, and what working with them has actually been like.
//
// A material points at its supplier by id, so the same supplier is one record across
// the library instead of a name typed five times. Admin-managed only: a designer reads
// the fabric, not the commercial relationship.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const supplierRules = require('../lib/suppliers');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const RELIABILITY = supplierRules.RELIABILITY;
const RELIABILITY_LABELS = supplierRules.RELIABILITY_LABELS;

const TABLES = [
    `CREATE TABLE IF NOT EXISTS suppliers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(160) NOT NULL,
        contact_name VARCHAR(160) DEFAULT NULL,
        phone VARCHAR(120) DEFAULT NULL,
        email VARCHAR(200) DEFAULT NULL,
        catalogue_url VARCHAR(900) DEFAULT NULL,
        address VARCHAR(500) DEFAULT NULL,
        reliability VARCHAR(16) NOT NULL DEFAULT 'untested',
        reliability_note VARCHAR(900) DEFAULT NULL,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_name (name)
    )`,
    `CREATE TABLE IF NOT EXISTS supplier_prices (
        id INT AUTO_INCREMENT PRIMARY KEY,
        supplier_id INT NOT NULL,
        material_id INT DEFAULT NULL,
        material_name VARCHAR(160) DEFAULT NULL,
        price_amount DECIMAL(12,2) DEFAULT NULL,
        currency VARCHAR(8) NOT NULL DEFAULT 'EGP',
        price_unit VARCHAR(20) DEFAULT NULL,
        seen_on DATE DEFAULT NULL,
        source VARCHAR(500) DEFAULT NULL,
        note VARCHAR(500) DEFAULT NULL,
        recorded_by VARCHAR(255) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_supplier (supplier_id, created_at),
        INDEX idx_material (material_id)
    )`
];

const COLUMNS = [
    ['materials', 'supplier_id', 'INT DEFAULT NULL']
];

async function ensureSchema(connection) {
    const report = { state: 'running', applied: [], present: [], failed: [], seeded: 0 };
    for (const ddl of TABLES) {
        const name = (ddl.match(/CREATE TABLE IF NOT EXISTS\s+(\w+)/) || [])[1] || 'table';
        try {
            await connection.execute(ddl);
            report.present.push(name);
        } catch (err) {
            report.failed.push({ target: name, error: codeOf(err) });

            console.error('suppliers: could not create ' + name + ': ' + err.message);
        }
    }
    for (const [table, column, definition] of COLUMNS) {
        try {
            const [columns] = await connection.execute('SHOW COLUMNS FROM `' + table + '`');
            if (!columns.map((row) => row.Field).includes(column)) {
                await connection.execute('ALTER TABLE `' + table + '` ADD COLUMN `' + column + '` ' + definition);
                report.applied.push(table + '.' + column);
            }
        } catch (err) {
            report.failed.push({ target: table + '.' + column, error: codeOf(err) });

        }
    }
    if (report.failed.length === 0) await seedFromLibrary(connection, report);
    report.state = report.failed.length === 0 ? 'done' : 'partial';
    lastReport = report;
    return report;
}

// The library already names a supplier on every material. Those names become records,
// once each, and the materials are pointed at them. Nothing is invented: a name that
// was only a string in the library arrives with no contact and no catalogue, and says
// so until somebody fills it in.
async function seedFromLibrary(connection, report) {
    try {
        const [rows] = await connection.execute(
            "SELECT DISTINCT supplier FROM materials WHERE supplier IS NOT NULL AND TRIM(supplier) <> ''"
        );
        let seeded = 0;
        for (const row of rows) {
            const name = String(row.supplier).trim();
            const [existing] = await connection.execute('SELECT id FROM suppliers WHERE name = ?', [name]);
            if (existing.length === 0) {
                await connection.execute(
                    'INSERT INTO suppliers (name, reliability, notes) VALUES (?, ?, ?)',
                    [name, 'untested', 'Seeded from the fabric library: the supplier name was recorded there. Contact, catalogue and terms are not recorded yet.']
                );
                seeded += 1;
            }
            const [created] = await connection.execute('SELECT id FROM suppliers WHERE name = ?', [name]);
            if (created.length) {
                await connection.execute('UPDATE materials SET supplier_id = ? WHERE supplier = ? AND supplier_id IS NULL', [created[0].id, name]);
            }
        }
        report.seeded = seeded;
    } catch (err) {
        report.failed.push({ target: 'seed', error: codeOf(err) });

        console.error('suppliers: could not seed from the library: ' + err.message);
    }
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

router.get('/suppliers/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try { report = await ensureSchemaOnce(); } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }], seeded: 0 };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({
        ready: report.state === 'done', state: report.state, present: report.present,
        seeded: report.seeded || 0,
        failed: (report.failed || []).map((row) => ({ target: row.target, error: row.error }))
    });
});

function supplierView(row, extras) {
    const extra = extras || {};
    return {
        id: row.id,
        name: row.name,
        contact_name: row.contact_name,
        phone: row.phone,
        email: row.email,
        catalogue_url: row.catalogue_url,
        address: row.address,
        reliability: row.reliability,
        reliability_label: RELIABILITY_LABELS[row.reliability] || row.reliability,
        reliability_note: row.reliability_note,
        notes: row.notes,
        materials: extra.materials || 0,
        prices: extra.prices || 0,
        latest_price: extra.latest_price || null
    };
}

router.get('/admin/suppliers', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT * FROM suppliers ORDER BY name ASC');
        const [counts] = await connection.execute('SELECT supplier_id, COUNT(*) AS n FROM materials WHERE supplier_id IS NOT NULL GROUP BY supplier_id');
        const [priceCounts] = await connection.execute('SELECT supplier_id, COUNT(*) AS n FROM supplier_prices GROUP BY supplier_id');
        const [latest] = await connection.execute(
            'SELECT * FROM supplier_prices ORDER BY seen_on DESC, id DESC'
        );
        const materialCounts = {};
        for (const row of counts) materialCounts[row.supplier_id] = Number(row.n);
        const priceCountMap = {};
        for (const row of priceCounts) priceCountMap[row.supplier_id] = Number(row.n);
        const latestMap = {};
        for (const row of latest) if (!latestMap[row.supplier_id]) latestMap[row.supplier_id] = row;
        res.json({
            suppliers: rows.map((row) => supplierView(row, {
                materials: materialCounts[row.id] || 0,
                prices: priceCountMap[row.id] || 0,
                latest_price: latestMap[row.id] ? {
                    amount: latestMap[row.id].price_amount === null ? null : Number(latestMap[row.id].price_amount),
                    unit: latestMap[row.id].price_unit,
                    seen_on: latestMap[row.id].seen_on,
                    material_name: latestMap[row.id].material_name
                } : null
            })),
            reliability: RELIABILITY.map((value) => ({ value: value, label: RELIABILITY_LABELS[value] }))
        });
    } catch (err) {
        console.error('Suppliers list error:', err.message);
        res.status(500).json({ error: 'Could not read the suppliers' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/suppliers/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A supplier id is required' });
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT * FROM suppliers WHERE id = ?', [id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Supplier not found' });
        const [prices] = await connection.execute(
            'SELECT * FROM supplier_prices WHERE supplier_id = ? ORDER BY seen_on DESC, id DESC LIMIT 50', [id]
        );
        const [materials] = await connection.execute(
            'SELECT id, name, price_amount, price_unit, availability FROM materials WHERE supplier_id = ? ORDER BY name', [id]
        );
        res.json({
            supplier: supplierView(rows[0], { materials: materials.length, prices: prices.length }),
            prices: prices.map((row) => ({
                id: row.id, material_id: row.material_id, material_name: row.material_name,
                price_amount: row.price_amount === null ? null : Number(row.price_amount),
                currency: row.currency, price_unit: row.price_unit, seen_on: row.seen_on,
                source: row.source, note: row.note, recorded_by: row.recorded_by, created_at: row.created_at
            })),
            materials: materials
        });
    } catch (err) {
        console.error('Supplier read error:', err.message);
        res.status(500).json({ error: 'Could not read the supplier' });
    } finally {
        if (connection) connection.release();
    }
});

const cleanSupplier = supplierRules.cleanSupplier;

router.post('/admin/suppliers', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const cleaned = cleanSupplier(req.body, false);
        if (cleaned.errors.length) return res.status(400).json({ error: cleaned.errors[0], errors: cleaned.errors });
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            `INSERT INTO suppliers (name, contact_name, phone, email, catalogue_url, address, reliability, reliability_note, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [cleaned.name, cleaned.contact_name, cleaned.phone, cleaned.email, cleaned.catalogue_url,
                cleaned.address, cleaned.reliability, cleaned.reliability_note, cleaned.notes]
        );
        const [rows] = await connection.execute('SELECT * FROM suppliers WHERE id = ?', [result.insertId]);
        res.status(201).json({ success: true, supplier: supplierView(rows[0]) });
    } catch (err) {
        if (String(err.code || '') === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That supplier is already on record' });
        console.error('Supplier create error:', err.message);
        res.status(500).json({ error: 'Could not save the supplier' });
    } finally {
        if (connection) connection.release();
    }
});

router.put('/admin/suppliers/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A supplier id is required' });
        const cleaned = cleanSupplier(req.body, true);
        if (cleaned.errors.length) return res.status(400).json({ error: cleaned.errors[0], errors: cleaned.errors });
        connection = await pool.getConnection();
        const [existing] = await connection.execute('SELECT * FROM suppliers WHERE id = ?', [id]);
        if (existing.length === 0) return res.status(404).json({ error: 'Supplier not found' });
        const row = existing[0];
        await connection.execute(
            `UPDATE suppliers SET name = ?, contact_name = ?, phone = ?, email = ?, catalogue_url = ?, address = ?,
                reliability = ?, reliability_note = ?, notes = ? WHERE id = ?`,
            [cleaned.name || row.name, cleaned.contact_name, cleaned.phone, cleaned.email, cleaned.catalogue_url,
                cleaned.address, cleaned.reliability, cleaned.reliability_note, cleaned.notes, id]
        );
        const [rows] = await connection.execute('SELECT * FROM suppliers WHERE id = ?', [id]);
        res.json({ success: true, supplier: supplierView(rows[0]) });
    } catch (err) {
        console.error('Supplier update error:', err.message);
        res.status(500).json({ error: 'Could not save the supplier' });
    } finally {
        if (connection) connection.release();
    }
});

// One price, on one day, from one supplier. The history is append-only: a new price
// never overwrites the old one, which is the point of keeping it.
router.post('/admin/suppliers/:id/prices', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A supplier id is required' });
        const body = req.body || {};
        const cleanedPrice = supplierRules.cleanPrice(body);
        if (cleanedPrice.errors.length) return res.status(400).json({ error: cleanedPrice.errors[0], errors: cleanedPrice.errors });

        connection = await pool.getConnection();
        const [supplier] = await connection.execute('SELECT id FROM suppliers WHERE id = ?', [id]);
        if (supplier.length === 0) return res.status(404).json({ error: 'Supplier not found' });
        let materialName = body.material_name ? String(body.material_name).trim().slice(0, 160) : null;
        let materialId = parseInt(body.material_id, 10);
        if (!Number.isInteger(materialId)) materialId = null;
        if (materialId) {
            const [rows] = await connection.execute('SELECT name FROM materials WHERE id = ?', [materialId]);
            if (rows.length) materialName = rows[0].name;
            else materialId = null;
        }
        await connection.execute(
            `INSERT INTO supplier_prices (supplier_id, material_id, material_name, price_amount, currency, price_unit, seen_on, source, note, recorded_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, materialId, materialName, cleanedPrice.price_amount, cleanedPrice.currency, cleanedPrice.price_unit,
                cleanedPrice.seen_on, cleanedPrice.source, cleanedPrice.note, req.user.email]
        );
        res.status(201).json({ success: true });
    } catch (err) {
        console.error('Supplier price error:', err.message);
        res.status(500).json({ error: 'Could not record the price' });
    } finally {
        if (connection) connection.release();
    }
});

// Pointing a material at its supplier record.
router.put('/admin/materials/:id/supplier', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A material id is required' });
        const supplierId = parseInt(req.body && req.body.supplier_id, 10);
        connection = await pool.getConnection();
        if (!Number.isInteger(supplierId)) {
            await connection.execute('UPDATE materials SET supplier_id = NULL WHERE id = ?', [id]);
            return res.json({ success: true, supplier_id: null });
        }
        const [rows] = await connection.execute('SELECT id FROM suppliers WHERE id = ?', [supplierId]);
        if (rows.length === 0) return res.status(404).json({ error: 'Supplier not found' });
        const [result] = await connection.execute('UPDATE materials SET supplier_id = ? WHERE id = ?', [supplierId, id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Material not found' });
        res.json({ success: true, supplier_id: supplierId });
    } catch (err) {
        console.error('Material supplier link error:', err.message);
        res.status(500).json({ error: 'Could not link the material' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, ensureSchemaOnce, schemaReport, RELIABILITY, RELIABILITY_LABELS };
