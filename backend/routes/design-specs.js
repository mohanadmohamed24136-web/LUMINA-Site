// Design-to-Make: the production specification behind a made-to-measure listing.
//
// A specification is its own versioned record, deliberately separate from the AI
// image and from the product listing. A designer writes it, the customer approves
// a numbered version, and production cannot start on a version nobody approved.
//
// Shape follows the measurements module: its own router mounted at /api, tables
// created on boot, a schema report, and additive columns only.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireDesigner, requireAdmin } = require('../middleware/auth');
const rules = require('../lib/design-spec');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS design_specs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        product_id INT NOT NULL,
        designer_email VARCHAR(255) NOT NULL,
        garment_type VARCHAR(32) NOT NULL DEFAULT 'tshirt',
        title VARCHAR(160),
        current_version INT NOT NULL DEFAULT 0,
        status VARCHAR(16) NOT NULL DEFAULT 'draft',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_product (product_id),
        INDEX idx_designer (designer_email, status)
    )`,
    `CREATE TABLE IF NOT EXISTS design_spec_versions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        spec_id INT NOT NULL,
        version INT NOT NULL,
        fields_json JSON NOT NULL,
        note TEXT,
        created_by VARCHAR(255) NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_spec_version (spec_id, version),
        FOREIGN KEY (spec_id) REFERENCES design_specs(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS design_spec_approvals (
        id INT AUTO_INCREMENT PRIMARY KEY,
        spec_id INT NOT NULL,
        spec_version INT NOT NULL,
        user_email VARCHAR(255) NOT NULL,
        approved_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_approval (spec_id, spec_version, user_email),
        FOREIGN KEY (spec_id) REFERENCES design_specs(id) ON DELETE CASCADE
    )`
];

const FEASIBILITY_TABLE = `CREATE TABLE IF NOT EXISTS design_spec_feasibility (
        id INT AUTO_INCREMENT PRIMARY KEY,
        spec_id INT NOT NULL,
        spec_version INT NOT NULL,
        item_key VARCHAR(48) NOT NULL,
        state VARCHAR(16) NOT NULL DEFAULT 'confirmed',
        note VARCHAR(500) DEFAULT NULL,
        acted_by VARCHAR(255) DEFAULT NULL,
        acted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_item (spec_id, spec_version, item_key),
        INDEX idx_spec (spec_id)
    )`;

const SPEC_COLUMNS = [
    ['reference_front_url', 'VARCHAR(900) DEFAULT NULL'],
    ['reference_back_url', 'VARCHAR(900) DEFAULT NULL']
];

const ORDER_ITEM_COLUMNS = [
    ['design_spec_id', 'INT DEFAULT NULL'],
    ['design_spec_version', 'INT DEFAULT NULL']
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

            console.error('design-specs: could not create ' + name + ': ' + err.message);
        }
    }
    try {
        await connection.execute(FEASIBILITY_TABLE);
        report.present.push('design_spec_feasibility');
    } catch (err) {
        report.failed.push({ target: 'design_spec_feasibility', error: codeOf(err) });

        console.error('design-specs: could not create design_spec_feasibility: ' + err.message);
    }
    try {
        const [specColumns] = await connection.execute('SHOW COLUMNS FROM `design_specs`');
        const haveSpec = specColumns.map((row) => row.Field);
        for (const [name, definition] of SPEC_COLUMNS) {
            if (haveSpec.includes(name)) { report.present.push('design_specs.' + name); continue; }
            try {
                await connection.execute('ALTER TABLE `design_specs` ADD COLUMN `' + name + '` ' + definition);
                report.applied.push('design_specs.' + name);
            } catch (err) {
                report.failed.push({ target: 'design_specs.' + name, error: codeOf(err) });

            }
        }
    } catch (err) {
        report.failed.push({ target: 'design_specs', error: codeOf(err) });

    }
    try {
        const [columns] = await connection.execute('SHOW COLUMNS FROM `order_items`');
        const present = columns.map((row) => row.Field);
        for (const [name, definition] of ORDER_ITEM_COLUMNS) {
            if (present.includes(name)) {
                report.present.push('order_items.' + name);
                continue;
            }
            try {
                await connection.execute('ALTER TABLE `order_items` ADD COLUMN `' + name + '` ' + definition);
                report.applied.push('order_items.' + name);
            } catch (err) {
                report.failed.push({ target: 'order_items.' + name, error: codeOf(err) });

                console.error('design-specs: could not add order_items.' + name + ': ' + err.message);
            }
        }
    } catch (err) {
        report.failed.push({ target: 'order_items', error: codeOf(err) });

    }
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
            lastReport = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
            throw err;
        });
    }
    return schemaPromise;
}

function schemaReport() {
    return lastReport;
}

function parseJson(value) {
    if (!value) return null;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch (err) {
        return null;
    }
}

async function productOr404(connection, productId) {
    const id = parseInt(productId, 10);
    if (!Number.isInteger(id) || id <= 0) return { error: 'Unknown listing' };
    const [rows] = await connection.execute(
        'SELECT id, name, designerEmail, product_type, garment_type FROM products WHERE id = ?',
        [id]
    );
    if (rows.length === 0) return { error: 'That listing was not found.' };
    return { product: rows[0] };
}

function specView(spec, versionRow) {
    return {
        id: spec.id,
        product_id: spec.product_id,
        designer_email: spec.designer_email,
        garment_type: spec.garment_type,
        title: spec.title,
        status: spec.status,
        current_version: Number(spec.current_version) || 0,
        updated_at: spec.updated_at,
        fields: versionRow ? parseJson(versionRow.fields_json) || {} : {},
        version_note: versionRow ? versionRow.note : null
    };
}

// Readiness probe for the specification schema: runs the check if this process
// has not run it yet and reports what each statement did. The messages are the
// database's own words about this module's tables, which is what a failed boot
// leaves behind and the only way to read it without platform logs. No rows, no
// user data, no credentials.
router.get('/design-specs/ready', async (req, res) => {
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

// Public: the field list the designer form is built from.
router.get('/design-specs/fields', (req, res) => {
    res.json({ fields: rules.SPEC_FIELDS, complexity: rules.COMPLEXITY, garments: rules.GARMENT_TYPES });
});

// The specification behind a listing, its versions, and whether the caller has
// approved the current one. Any signed-in account can read it: the customer has
// to be able to read what they are approving.
router.get('/design-specs/product/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await productOr404(connection, req.params.id);
        if (found.error) return res.status(404).json({ error: found.error });
        const product = found.product;

        const [specs] = await connection.execute('SELECT * FROM design_specs WHERE product_id = ?', [product.id]);
        if (specs.length === 0) {
            return res.json({ product: { id: product.id, name: product.name, product_type: product.product_type }, spec: null });
        }
        const spec = specs[0];
        const [versions] = await connection.execute(
            'SELECT * FROM design_spec_versions WHERE spec_id = ? ORDER BY version DESC LIMIT 30',
            [spec.id]
        );
        const current = versions.find((row) => Number(row.version) === Number(spec.current_version)) || versions[0] || null;

        const [mine] = await connection.execute(
            'SELECT spec_version, approved_at FROM design_spec_approvals WHERE spec_id = ? AND user_email = ? ORDER BY spec_version DESC LIMIT 1',
            [spec.id, req.user.email]
        );

        const payload = {
            product: { id: product.id, name: product.name, product_type: product.product_type, garment_type: product.garment_type || 'tshirt' },
            spec: specView(spec, current),
            versions: versions.map((row) => ({ version: row.version, created_at: row.created_at, created_by: row.created_by, note: row.note })),
            missing: rules.missingFields(parseJson(current ? current.fields_json : null) || {}),
            my_approval: mine.length > 0 ? { version: mine[0].spec_version, approved_at: mine[0].approved_at } : null,
            can_edit: req.user.role === 'admin' || String(req.user.email).toLowerCase() === String(spec.designer_email).toLowerCase()
        };

        if (payload.can_edit) {
            const [approvals] = await connection.execute(
                'SELECT user_email, spec_version, approved_at FROM design_spec_approvals WHERE spec_id = ? ORDER BY approved_at DESC LIMIT 50',
                [spec.id]
            );
            payload.approvals = approvals;
        }
        res.json(payload);
    } catch (err) {
        console.error('Read design spec error:', err.message);
        res.status(500).json({ error: 'Could not read the specification' });
    } finally {
        if (connection) connection.release();
    }
});

// Save a new version of the specification. Every save is a new version, and a
// save takes the specification out of published until the designer publishes it
// again, so an approved version can never change underneath a customer.
router.post('/design-specs/product/:id', requireDesigner, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await productOr404(connection, req.params.id);
        if (found.error) return res.status(404).json({ error: found.error });
        const product = found.product;

        const isOwner = String(product.designerEmail).toLowerCase() === String(req.user.email).toLowerCase();
        if (!isOwner && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'This listing belongs to another designer.' });
        }
        if (String(product.product_type || 'stock') !== 'made_to_measure') {
            return res.status(400).json({ error: 'A production specification only applies to a made-to-measure piece.' });
        }

        const checked = rules.validateSpec(req.body || {});
        if (checked.errors.length > 0) {
            return res.status(400).json({ error: checked.errors[0], errors: checked.errors });
        }

        const note = req.body && req.body.note ? String(req.body.note).slice(0, 500) : null;
        const title = req.body && req.body.title ? String(req.body.title).slice(0, 160) : product.name;

        const [existing] = await connection.execute('SELECT * FROM design_specs WHERE product_id = ?', [product.id]);
        let specId;
        let version;
        if (existing.length === 0) {
            // The first save is version 1 and is the current version: a spec whose
            // current_version stayed at 0 has a version row nobody can publish.
            version = rules.nextVersion(0);
            const [inserted] = await connection.execute(
                'INSERT INTO design_specs (product_id, designer_email, garment_type, title, current_version, status) VALUES (?, ?, ?, ?, ?, ?)',
                [product.id, product.designerEmail, product.garment_type || 'tshirt', title, version, 'draft']
            );
            specId = inserted.insertId;
        } else {
            specId = existing[0].id;
            // The next number comes from the versions that exist, not from the
            // pointer on the spec: a pointer that ever drifts would otherwise make
            // the next save collide with a version already written.
            const [highest] = await connection.execute(
                'SELECT COALESCE(MAX(version), 0) AS highest FROM design_spec_versions WHERE spec_id = ?',
                [specId]
            );
            version = rules.nextVersion(highest[0] ? highest[0].highest : 0);
            await connection.execute(
                'UPDATE design_specs SET current_version = ?, status = ?, title = ?, updated_at = NOW() WHERE id = ?',
                [version, 'draft', title, specId]
            );
        }

        await connection.execute(
            'INSERT INTO design_spec_versions (spec_id, version, fields_json, note, created_by) VALUES (?, ?, ?, ?, ?)',
            [specId, version, JSON.stringify(checked.values), note, req.user.email]
        );

        res.status(201).json({
            spec_id: specId,
            version: version,
            status: 'draft',
            missing: rules.missingFields(checked.values)
        });
    } catch (err) {
        console.error('Save design spec error:', err.message);
        res.status(500).json({ error: 'Could not save the specification' });
    } finally {
        if (connection) connection.release();
    }
});

// Publish the current version so customers can read and approve it.
router.post('/design-specs/product/:id/publish', requireDesigner, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await productOr404(connection, req.params.id);
        if (found.error) return res.status(404).json({ error: found.error });
        const product = found.product;
        const isOwner = String(product.designerEmail).toLowerCase() === String(req.user.email).toLowerCase();
        if (!isOwner && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'This listing belongs to another designer.' });
        }

        const [specs] = await connection.execute('SELECT * FROM design_specs WHERE product_id = ?', [product.id]);
        if (specs.length === 0) return res.status(404).json({ error: 'Write the specification first.' });
        const spec = specs[0];
        const [versions] = await connection.execute(
            'SELECT * FROM design_spec_versions WHERE spec_id = ? AND version = ?',
            [spec.id, spec.current_version]
        );
        if (versions.length === 0) return res.status(409).json({ error: 'The current version is missing.' });

        const missing = rules.missingFields(parseJson(versions[0].fields_json) || {});
        if (missing.length > 0) {
            return res.status(400).json({ error: 'Still missing: ' + missing.join(', '), missing: missing });
        }

        await connection.execute("UPDATE design_specs SET status = 'published', updated_at = NOW() WHERE id = ?", [spec.id]);
        res.json({ spec_id: spec.id, version: spec.current_version, status: 'published' });
    } catch (err) {
        console.error('Publish design spec error:', err.message);
        res.status(500).json({ error: 'Could not publish the specification' });
    } finally {
        if (connection) connection.release();
    }
});

// The customer approves one numbered version. A later version needs its own yes.
router.post('/design-specs/product/:id/approve', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await productOr404(connection, req.params.id);
        if (found.error) return res.status(404).json({ error: found.error });
        const product = found.product;

        const [specs] = await connection.execute('SELECT * FROM design_specs WHERE product_id = ?', [product.id]);
        if (specs.length === 0) return res.status(409).json({ error: 'This piece has no production specification yet.' });
        const spec = specs[0];
        if (spec.status !== 'published') {
            return res.status(409).json({ error: 'The designer is still editing this specification.' });
        }
        if (String(spec.designer_email).toLowerCase() === String(req.user.email).toLowerCase()) {
            return res.status(403).json({ error: 'A designer cannot approve their own specification as the customer.' });
        }

        await connection.execute(
            'INSERT INTO design_spec_approvals (spec_id, spec_version, user_email) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE approved_at = NOW()',
            [spec.id, spec.current_version, req.user.email]
        );
        res.json({ success: true, spec_id: spec.id, version: spec.current_version });
    } catch (err) {
        console.error('Approve design spec error:', err.message);
        res.status(500).json({ error: 'Could not record the approval' });
    } finally {
        if (connection) connection.release();
    }
});

// The checklist a designer reads before a version goes out. Suggestions, with the
// reasons, and whatever the designer has already confirmed or dismissed on this version.
router.get('/design-specs/:id/feasibility', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const specId = Number(req.params.id);
        const [specs] = await connection.execute('SELECT * FROM design_specs WHERE id = ?', [specId]);
        const spec = specs[0];
        if (!spec) return res.status(404).json({ error: 'Specification not found' });
        const isOwner = String(spec.designer_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isOwner && req.user.role !== 'admin') return res.status(404).json({ error: 'Specification not found' });

        const [versions] = await connection.execute(
            'SELECT * FROM design_spec_versions WHERE spec_id = ? ORDER BY version DESC LIMIT 1',
            [specId]
        );
        const version = versions[0] || null;
        const values = version ? (typeof version.fields_json === 'string' ? JSON.parse(version.fields_json) : version.fields_json) : {};
        const suggestions = rules.feasibilitySuggestions(values, spec.garment_type);

        let states = [];
        if (version) {
            const [rows] = await connection.execute(
                'SELECT item_key, state, note, acted_at FROM design_spec_feasibility WHERE spec_id = ? AND spec_version = ?',
                [specId, version.version]
            );
            states = rows;
        }
        const byKey = {};
        for (const row of states) byKey[row.item_key] = row;
        res.json({
            spec_id: specId,
            spec_version: version ? version.version : null,
            reference_views: rules.referenceViews(spec),
            items: suggestions.map((item) => Object.assign({}, item, {
                state: byKey[item.key] ? byKey[item.key].state : 'suggested',
                decided_note: byKey[item.key] ? byKey[item.key].note : null,
                decided_at: byKey[item.key] ? byKey[item.key].acted_at : null
            })),
            note: 'Each line is a suggestion with a reason. Confirm or dismiss it: nothing here blocks the version, and none of it is a verdict on the garment.'
        });
    } catch (err) {
        console.error('Feasibility read error:', err.message);
        res.status(500).json({ error: 'Could not read the checklist' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/design-specs/:id/feasibility', requireDesigner, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const specId = Number(req.params.id);
        const [specs] = await connection.execute('SELECT * FROM design_specs WHERE id = ?', [specId]);
        const spec = specs[0];
        if (!spec) return res.status(404).json({ error: 'Specification not found' });
        const isOwner = String(spec.designer_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isOwner && req.user.role !== 'admin') return res.status(404).json({ error: 'Specification not found' });

        const body = req.body || {};
        const itemKey = String(body.item_key || '').trim();
        const state = String(body.state || '').trim();
        if (!itemKey) return res.status(400).json({ error: 'Which item?' });
        if (!['confirmed', 'dismissed'].includes(state)) return res.status(400).json({ error: 'An item is either confirmed or dismissed' });

        const [versions] = await connection.execute(
            'SELECT version, fields_json FROM design_spec_versions WHERE spec_id = ? ORDER BY version DESC LIMIT 1',
            [specId]
        );
        if (!versions[0]) return res.status(409).json({ error: 'There is no version to check yet' });
        const version = versions[0].version;
        const values = typeof versions[0].fields_json === 'string' ? JSON.parse(versions[0].fields_json) : versions[0].fields_json;
        const known = rules.feasibilitySuggestions(values, spec.garment_type).some((item) => item.key === itemKey);
        if (!known) return res.status(400).json({ error: 'That is not one of the suggestions for this version' });

        await connection.execute(
            `INSERT INTO design_spec_feasibility (spec_id, spec_version, item_key, state, note, acted_by)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE state = VALUES(state), note = VALUES(note), acted_by = VALUES(acted_by), acted_at = NOW()`,
            [specId, version, itemKey, state, String(body.note || '').slice(0, 500) || null, req.user.email]
        );
        res.json({ spec_id: specId, spec_version: version, item_key: itemKey, state: state });
    } catch (err) {
        console.error('Feasibility decision error:', err.message);
        res.status(500).json({ error: 'Could not save the decision' });
    } finally {
        if (connection) connection.release();
    }
});

// Front and back reference views. Pictures the designer worked from, stored on the
// specification and labelled as reference rather than as a photograph of the piece.
router.post('/design-specs/:id/reference-views', requireDesigner, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const specId = Number(req.params.id);
        const [specs] = await connection.execute('SELECT * FROM design_specs WHERE id = ?', [specId]);
        const spec = specs[0];
        if (!spec) return res.status(404).json({ error: 'Specification not found' });
        const isOwner = String(spec.designer_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isOwner && req.user.role !== 'admin') return res.status(404).json({ error: 'Specification not found' });
        const front = req.body && req.body.front_url ? String(req.body.front_url).slice(0, 900) : null;
        const back = req.body && req.body.back_url ? String(req.body.back_url).slice(0, 900) : null;
        if (!front && !back) return res.status(400).json({ error: 'Send a front view, a back view, or both' });
        await connection.execute(
            'UPDATE design_specs SET reference_front_url = COALESCE(?, reference_front_url), reference_back_url = COALESCE(?, reference_back_url) WHERE id = ?',
            [front, back, specId]
        );
        const [fresh] = await connection.execute('SELECT * FROM design_specs WHERE id = ?', [specId]);
        res.json({ reference_views: rules.referenceViews(fresh[0]) });
    } catch (err) {
        console.error('Reference views error:', err.message);
        res.status(500).json({ error: 'Could not save the reference views' });
    } finally {
        if (connection) connection.release();
    }
});

// Removing a specification that has lost its listing, or one a designer abandoned.
// Admin only: a spec is the record of what a customer approved, so it is not something
// a designer deletes at will. Its versions and approvals go with it.
router.delete('/admin/design-specs/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const specId = Number(req.params.id);
        if (!Number.isFinite(specId)) return res.status(400).json({ error: 'Unknown specification' });
        const [specs] = await connection.execute('SELECT * FROM design_specs WHERE id = ?', [specId]);
        if (!specs[0]) return res.status(404).json({ error: 'Specification not found' });
        const removed = { versions: 0, approvals: 0, feasibility: 0 };
        for (const [table, key] of [['design_spec_versions', 'versions'], ['design_spec_approvals', 'approvals'], ['design_spec_feasibility', 'feasibility']]) {
            try {
                const [out] = await connection.execute('DELETE FROM ' + table + ' WHERE spec_id = ?', [specId]);
                removed[key] = out.affectedRows;
            } catch (err) {
                // A table that does not exist yet has nothing to remove.
            }
        }
        await connection.execute('DELETE FROM design_specs WHERE id = ?', [specId]);
        res.json({ removed: { spec: { id: specId, product_id: specs[0].product_id, title: specs[0].title }, rows: removed } });
    } catch (err) {
        console.error('Admin spec delete error:', err.message);
        res.status(500).json({ error: 'Could not remove the specification' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = {
    router,
    ensureSchemaOnce,
    schemaReport,
    rules
};
