// Fabric library: the tables, the admin routes that keep them, and the read the
// designer's picker uses.
//
// Shape follows the other modules: its own router mounted at /api, tables created on
// boot, a readiness probe, and a seed that runs once when the table is empty.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const rules = require('../lib/materials');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS materials (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(160) NOT NULL,
        category VARCHAR(32) NOT NULL DEFAULT 'knit',
        composition VARCHAR(240) DEFAULT NULL,
        gsm INT DEFAULT NULL,
        colours_json JSON DEFAULT NULL,
        supplier VARCHAR(160) DEFAULT NULL,
        quote_only TINYINT NOT NULL DEFAULT 0,
        price_amount DECIMAL(12,2) DEFAULT NULL,
        price_currency VARCHAR(8) NOT NULL DEFAULT 'EGP',
        price_unit VARCHAR(16) DEFAULT NULL,
        price_seen_on DATE DEFAULT NULL,
        price_source VARCHAR(240) DEFAULT NULL,
        minimum_order VARCHAR(120) DEFAULT NULL,
        availability VARCHAR(16) NOT NULL DEFAULT 'available',
        availability_changed_by VARCHAR(255) DEFAULT NULL,
        availability_changed_at DATETIME DEFAULT NULL,
        suitable_garments_json JSON DEFAULT NULL,
        care_notes VARCHAR(400) DEFAULT NULL,
        notes VARCHAR(600) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_category (category, availability)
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

            console.error('materials: could not create ' + name + ': ' + err.message);
        }
    }

    // One row per material name, so two cold starts cannot both seed the same fabric.
    // The index is added after the table and is never a reason to call the module
    // broken: if duplicate names already exist, the admin has to settle them first and
    // the probe says so in its own words.
    if (report.failed.length === 0) {
        try {
            const [index] = await connection.execute("SHOW INDEX FROM materials WHERE Key_name = 'uniq_material_name'");
            if (index.length > 0) {
                report.present.push('materials.uniq_material_name');
            } else {
                try {
                    await connection.execute('ALTER TABLE materials ADD UNIQUE KEY uniq_material_name (name)');
                    report.applied.push('materials.uniq_material_name');
                } catch (err) {
                    if (/Duplicate entry/i.test(err.message)) {
                        console.warn('materials: two rows share a name, so the unique key waits: ' + err.message);
                    } else {
                        report.failed.push({ target: 'materials.uniq_material_name', error: codeOf(err) });

                    }
                }
            }
        } catch (err) {
            report.failed.push({ target: 'materials.uniq_material_name', error: codeOf(err) });

        }
    }
    // The researched prices, written once per material by name. A first boot that was
    // cut short finishes on the next one, and a material an admin deleted stays
    // deleted because the seed only ever adds what is missing by name.
    if (report.failed.length === 0) {
        try {
            const [existing] = await connection.execute('SELECT name FROM materials');
            const names = existing.map((row) => String(row.name).toLowerCase());
            let added = 0;
            for (const row of rules.seedRows()) {
                if (names.includes(String(row.name).toLowerCase())) continue;
                await insertMaterial(connection, row);
                added += 1;
            }
            if (added > 0) report.applied.push('seeded:' + added);
        } catch (err) {
            report.failed.push({ target: 'seed', error: codeOf(err) });

            console.error('materials: could not seed the library:', err.message);
        }
    }
    report.state = report.failed.length === 0 ? 'done' : 'partial';
    lastReport = report;
    return report;
}

async function insertMaterial(connection, values) {
    const [result] = await connection.execute(
        'INSERT IGNORE INTO materials (name, category, composition, gsm, colours_json, supplier, quote_only, price_amount, price_currency, price_unit, price_seen_on, price_source, minimum_order, availability, suitable_garments_json, care_notes, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [values.name, values.category, values.composition, values.gsm, JSON.stringify(values.colours || []), values.supplier,
            values.quote_only || 0, values.price_amount, values.price_currency || 'EGP', values.price_unit, values.price_seen_on,
            values.price_source, values.minimum_order, values.availability || 'available',
            JSON.stringify(values.suitable_garments || []), values.care_notes, values.notes]
    );
    return result.insertId;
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

function parseList(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        return String(value).split(',').map((part) => part.trim()).filter(Boolean);
    }
}

// What the picker and the admin table both need, with the price already labelled so
// the client never formats money on its own.
function materialView(row) {
    return {
        id: row.id,
        name: row.name,
        category: row.category,
        composition: row.composition,
        gsm: row.gsm === null ? null : Number(row.gsm),
        colours: parseList(row.colours_json),
        supplier: row.supplier,
        quote_only: Number(row.quote_only) === 1,
        price_amount: row.price_amount === null ? null : Number(row.price_amount),
        price_currency: row.price_currency,
        price_unit: row.price_unit,
        price_seen_on: row.price_seen_on instanceof Date
            ? row.price_seen_on.toISOString().slice(0, 10)
            : (row.price_seen_on ? String(row.price_seen_on).slice(0, 10) : null),
        price_source: row.price_source,
        price_label: rules.priceLabel(row),
        minimum_order: row.minimum_order,
        availability: row.availability,
        availability_label: rules.availabilityLabel(row.availability),
        availability_changed_by: row.availability_changed_by || null,
        availability_changed_at: row.availability_changed_at || null,
        suitable_garments: parseList(row.suitable_garments_json),
        care_notes: row.care_notes,
        notes: row.notes
    };
}

router.get('/materials/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try {
            report = await ensureSchemaOnce();
        } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({
        ready: report.state === 'done',
        state: report.state,
        applied: report.applied,
        present: report.present,
        failed: (report.failed || []).map((row) => ({ target: row.target, error: row.error }))
    });
});

// The vocabulary the admin form is built from.
router.get('/materials/options', (req, res) => {
    res.json({
        categories: rules.CATEGORIES,
        availability: rules.AVAILABILITY.map((value) => ({ value: value, label: rules.AVAILABILITY_LABELS[value] })),
        units: rules.PRICE_UNITS.map((value) => ({ value: value, label: rules.UNIT_LABELS[value] })),
        garments: rules.GARMENTS
    });
});

// What a designer's picker asks for: the materials that suit this garment and can
// actually be cut. Out-of-stock and sourcing materials are listed with their state
// rather than hidden, so a designer is not left wondering why a fabric vanished.
router.get('/materials', async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT * FROM materials ORDER BY name ASC');
        const garment = String(req.query.suitable_for || '').toLowerCase();
        const list = rows
            .filter((row) => (garment ? rules.suitsGarment({ suitable_garments: parseList(row.suitable_garments_json) }, garment) : true))
            .map(materialView);
        res.json({ materials: list, count: list.length });
    } catch (err) {
        console.error('Read materials error:', err.message);
        res.status(500).json({ error: 'Could not read the fabric library' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/materials', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT * FROM materials ORDER BY name ASC');
        res.json({ materials: rows.map(materialView), count: rows.length });
    } catch (err) {
        console.error('Admin read materials error:', err.message);
        res.status(500).json({ error: 'Could not read the fabric library' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/admin/materials', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const checked = rules.validateMaterial(req.body || {});
        if (!checked.ok) return res.status(400).json({ error: checked.errors[0], errors: checked.errors });
        connection = await pool.getConnection();
        const id = await insertMaterial(connection, checked.values);
        const [rows] = await connection.execute('SELECT * FROM materials WHERE id = ?', [id]);
        res.status(201).json({ material: materialView(rows[0]) });
    } catch (err) {
        console.error('Create material error:', err.message);
        res.status(500).json({ error: 'Could not save the material' });
    } finally {
        if (connection) connection.release();
    }
});

router.put('/admin/materials/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'A material id is required' });
        const checked = rules.validateMaterial(req.body || {});
        if (!checked.ok) return res.status(400).json({ error: checked.errors[0], errors: checked.errors });
        const v = checked.values;
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'UPDATE materials SET name = ?, category = ?, composition = ?, gsm = ?, colours_json = ?, supplier = ?, quote_only = ?, price_amount = ?, price_currency = ?, price_unit = ?, price_seen_on = ?, price_source = ?, minimum_order = ?, suitable_garments_json = ?, care_notes = ?, notes = ? WHERE id = ?',
            [v.name, v.category, v.composition, v.gsm, JSON.stringify(v.colours), v.supplier, v.quote_only, v.price_amount,
                v.price_currency || 'EGP', v.price_unit, v.price_seen_on, v.price_source, v.minimum_order,
                JSON.stringify(v.suitable_garments), v.care_notes, v.notes, id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Material not found' });
        const [rows] = await connection.execute('SELECT * FROM materials WHERE id = ?', [id]);
        res.json({ material: materialView(rows[0]) });
    } catch (err) {
        console.error('Update material error:', err.message);
        res.status(500).json({ error: 'Could not save the material' });
    } finally {
        if (connection) connection.release();
    }
});

// Availability moves on its own: a fabric runs low without its price changing, and
// the price that was seen stays exactly as it was recorded.
router.put('/admin/materials/:id/availability', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        const state = String((req.body && req.body.availability) || '').toLowerCase();
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'A material id is required' });
        if (!rules.AVAILABILITY.includes(state)) return res.status(400).json({ error: 'Availability must be one of ' + rules.AVAILABILITY.join(', ') });
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'UPDATE materials SET availability = ?, availability_changed_by = ?, availability_changed_at = NOW() WHERE id = ?',
            [state, req.user ? req.user.email : null, id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Material not found' });
        const [rows] = await connection.execute('SELECT * FROM materials WHERE id = ?', [id]);
        res.json({ material: materialView(rows[0]) });
    } catch (err) {
        console.error('Availability change error:', err.message);
        res.status(500).json({ error: 'Could not change the availability' });
    } finally {
        if (connection) connection.release();
    }
});

router.delete('/admin/materials/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'A material id is required' });
        connection = await pool.getConnection();
        const [result] = await connection.execute('DELETE FROM materials WHERE id = ?', [id]);
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Material not found' });
        res.json({ success: true, id: id });
    } catch (err) {
        console.error('Delete material error:', err.message);
        res.status(500).json({ error: 'Could not delete the material' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = {
    router,
    ensureSchemaOnce,
    schemaReport,
    materialView
};
