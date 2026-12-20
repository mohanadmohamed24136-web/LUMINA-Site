// LUMINA for Business: a company profile, a bulk request, one quotation, a sample
// decision, and delivery in batches where every unit carries a code back to its run.
//
// The line this module holds: a size distribution is counts. It never holds people,
// and it never holds measurements. There is no field here that could store one, and the
// routes refuse a body that tries.

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('cloudinary').v2;
const media = require('../lib/media-cleanup');

// A company logo is an image and nothing else. It goes to the same storage the rest of
// the site's images use, and only an image type is accepted.
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});
const LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const logoStorage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: { folder: 'lumina_business_logos', allowed_formats: ['jpg', 'jpeg', 'png', 'webp'], transformation: [{ width: 600, height: 600, crop: 'limit' }] }
});
const logoUpload = multer({
    storage: logoStorage,
    limits: { fileSize: 4 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (!LOGO_TYPES.includes(file.mimetype)) {
            const error = new Error('The logo has to be a JPEG, PNG or WebP image');
            error.status = 400;
            return cb(error);
        }
        cb(null, true);
    }
}).single('logo');
const rules = require('../lib/business');
const { failUpload, codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS business_accounts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        owner_email VARCHAR(255) NOT NULL,
        company_name VARCHAR(200) NOT NULL,
        contact_name VARCHAR(160) DEFAULT NULL,
        contact_phone VARCHAR(60) DEFAULT NULL,
        tax_reference VARCHAR(80) DEFAULT NULL,
        address VARCHAR(500) DEFAULT NULL,
        logo_url VARCHAR(900) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_owner (owner_email)
    )`,
    `CREATE TABLE IF NOT EXISTS business_requests (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(24) NOT NULL,
        business_id INT NOT NULL,
        garment_type VARCHAR(160) NOT NULL,
        quantity INT NOT NULL,
        tiers TEXT,
        branding TEXT,
        size_distribution TEXT,
        deadline DATE DEFAULT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'open',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_code (code),
        INDEX idx_business (business_id)
    )`,
    `CREATE TABLE IF NOT EXISTS business_quotations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        total_amount DECIMAL(12,2) NOT NULL,
        unit_price DECIMAL(12,2) DEFAULT NULL,
        currency VARCHAR(8) NOT NULL DEFAULT 'EGP',
        note VARCHAR(500) DEFAULT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'sent',
        sent_by VARCHAR(255) DEFAULT NULL,
        sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        accepted_at DATETIME DEFAULT NULL,
        accepted_by VARCHAR(255) DEFAULT NULL,
        UNIQUE KEY uniq_request_quote (request_id)
    )`,
    `CREATE TABLE IF NOT EXISTS business_samples (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        status VARCHAR(24) NOT NULL DEFAULT 'requested',
        note VARCHAR(500) DEFAULT NULL,
        requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        decided_by VARCHAR(255) DEFAULT NULL,
        decided_at DATETIME DEFAULT NULL,
        UNIQUE KEY uniq_request_sample (request_id)
    )`,
    `CREATE TABLE IF NOT EXISTS business_batches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        batch_number INT NOT NULL,
        units INT NOT NULL,
        note VARCHAR(500) DEFAULT NULL,
        recorded_by VARCHAR(255) DEFAULT NULL,
        delivered_at DATETIME DEFAULT NULL,
        INDEX idx_request (request_id)
    )`,
    `CREATE TABLE IF NOT EXISTS business_units (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        batch_id INT NOT NULL,
        unit_code VARCHAR(48) NOT NULL,
        size_label VARCHAR(8) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_unit (unit_code),
        INDEX idx_request (request_id)
    )`
];

// Columns that already exist in a deployed database keep the default they were
// created with, so the fix has to be applied to the table as well as to the create
// statement. A batch is not delivered when it is recorded: the column used to
// default to the current time, which made every new batch claim delivery the
// moment it was written.
const ALTERS = [
    'ALTER TABLE `business_batches` MODIFY COLUMN `delivered_at` DATETIME NULL DEFAULT NULL'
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

            console.error('business: could not create ' + name + ': ' + err.message);
        }
    }
    for (const statement of ALTERS) {
        try {
            await connection.execute(statement);
            report.applied.push(statement.replace(/^ALTER TABLE `?/, '').replace(/`? .*$/, '') + '.delivered_at');
        } catch (err) {
            report.failed.push({ target: 'alter', error: codeOf(err) });

            console.error('business: could not apply ' + statement + ': ' + err.message);
        }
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

router.get('/business/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try { report = await ensureSchemaOnce(); } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({ ready: report.state === 'done', state: report.state, present: report.present, failed: report.failed });
});

// Measurements are not part of this module. A body that carries them is refused loudly
// rather than quietly ignored, so nobody thinks their numbers were stored somewhere.
const MEASUREMENT_KEYS = ['measurements', 'measurement', 'fit_passport', 'sizes_per_person', 'people'];
function carriesMeasurements(body) {
    if (!body || typeof body !== 'object') return null;
    for (const key of MEASUREMENT_KEYS) {
        if (body[key] !== undefined && body[key] !== null) return key;
    }
    if (Array.isArray(body.size_distribution) && body.size_distribution.some((row) => row && typeof row === 'object' && ('bust' in row || 'waist' in row || 'hips' in row))) {
        return 'size_distribution as people';
    }
    return null;
}

function parseJson(value, fallback) {
    if (!value) return fallback;
    if (typeof value === 'object') return value;
    try { return JSON.parse(value); } catch (err) { return fallback; }
}

function businessView(row) {
    if (!row) return null;
    return {
        id: row.id,
        owner_email: row.owner_email,
        company_name: row.company_name,
        contact_name: row.contact_name,
        contact_phone: row.contact_phone,
        tax_reference: row.tax_reference,
        address: row.address,
        logo_url: row.logo_url,
        created_at: row.created_at
    };
}

async function loadBusinessFor(connection, email) {
    const [rows] = await connection.execute('SELECT * FROM business_accounts WHERE owner_email = ?', [String(email || '').toLowerCase()]);
    return rows[0] || null;
}

async function requestDetail(connection, request) {
    const [quotes] = await connection.execute('SELECT * FROM business_quotations WHERE request_id = ?', [request.id]);
    const [samples] = await connection.execute('SELECT * FROM business_samples WHERE request_id = ?', [request.id]);
    const [batches] = await connection.execute('SELECT * FROM business_batches WHERE request_id = ? ORDER BY batch_number ASC', [request.id]);
    const [units] = await connection.execute('SELECT COUNT(*) AS n FROM business_units WHERE request_id = ?', [request.id]);
    // Each unit of a recorded batch carries a code back to its run, so a piece can be
    // traced to the batch it was cut in. The console shows the codes, not just a count.
    const [unitRanges] = await connection.execute(
        'SELECT batch_id, COUNT(*) AS n, MIN(unit_code) AS first_code, MAX(unit_code) AS last_code FROM business_units WHERE request_id = ? GROUP BY batch_id',
        [request.id]
    );
    const quotation = quotes[0] || null;
    const sample = samples[0] || null;
    return {
        id: request.id,
        code: request.code,
        garment_type: request.garment_type,
        quantity: Number(request.quantity),
        tiers: parseJson(request.tiers, []),
        branding: request.branding,
        size_distribution: parseJson(request.size_distribution, {}),
        deadline: request.deadline ? rules.dayText(request.deadline) : null,
        status: request.status,
        created_at: request.created_at,
        quotation: quotation ? {
            id: quotation.id,
            total_amount: Number(quotation.total_amount),
            unit_price: quotation.unit_price === null ? null : Number(quotation.unit_price),
            currency: quotation.currency,
            note: quotation.note,
            status: quotation.status,
            sent_at: quotation.sent_at,
            accepted_at: quotation.accepted_at
        } : null,
        sample: sample ? { id: sample.id, status: sample.status, note: sample.note, requested_at: sample.requested_at, decided_at: sample.decided_at } : null,
        sample_state: rules.sampleState(sample),
        batches: batches.map((b) => {
            const range = unitRanges.filter((u) => Number(u.batch_id) === Number(b.id))[0];
            return {
                id: b.id,
                batch_number: b.batch_number,
                units: Number(b.units),
                note: b.note,
                delivered_at: b.delivered_at,
                unit_codes: range ? { count: Number(range.n), first: range.first_code, last: range.last_code } : { count: 0, first: null, last: null }
            };
        }),
        batch_state: rules.batchState(request, batches),
        units_recorded: Number(units[0].n) || 0,
        stage: rules.requestStage(request, quotation, sample, batches)
    };
}

router.post('/business/profile', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const body = req.body || {};
        const company = String(body.company_name || '').trim();
        if (!company) return res.status(400).json({ error: 'A company name is required', code: 'business_company_name_required' });
        const email = String(req.user.email).toLowerCase();
        await connection.execute(
            `INSERT INTO business_accounts (owner_email, company_name, contact_name, contact_phone, tax_reference, address, logo_url)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE company_name = VALUES(company_name), contact_name = VALUES(contact_name),
                 contact_phone = VALUES(contact_phone), tax_reference = VALUES(tax_reference),
                 address = VALUES(address), logo_url = VALUES(logo_url)`,
            [email, company.slice(0, 200), String(body.contact_name || '').slice(0, 160) || null,
             String(body.contact_phone || '').slice(0, 60) || null, String(body.tax_reference || '').slice(0, 80) || null,
             String(body.address || '').slice(0, 500) || null, String(body.logo_url || '').slice(0, 900) || null]
        );
        const row = await loadBusinessFor(connection, email);
        res.json({ business: businessView(row) });
    } catch (err) {
        console.error('Business profile error:', err.message);
        res.status(500).json({ error: 'Could not save the company profile' });
    } finally {
        if (connection) connection.release();
    }
});

// The logo arrives as a file and comes back as a URL on the profile. Stored separately
// from the rest of the profile so a failed image never blocks the company details.
router.post('/business/logo', requireAuth, (req, res) => {
    logoUpload(req, res, async (err) => {
        if (err) {
            return failUpload(res, req, err);
        }
        if (!req.file) return res.status(400).json({ error: 'No image arrived', code: 'business_image_required' });
        let connection;
        try {
            await ensureSchemaOnce();
            connection = await pool.getConnection();
            const business = await loadBusinessFor(connection, req.user.email);
            if (!business) return res.status(400).json({ error: 'Create the company profile first', code: 'business_profile_first' });
            const url = req.file.path || req.file.secure_url || req.file.url;
            await connection.execute('UPDATE business_accounts SET logo_url = ? WHERE id = ?', [url, business.id]);
            // A replaced logo is deleted, not left in storage: the privacy policy says
            // the company image goes when it is replaced or the company is removed.
            let replaced = false;
            if (business.logo_url && business.logo_url !== url) {
                replaced = await media.destroyUrl(business.logo_url);
            }
            res.json({ business: businessView(Object.assign({}, business, { logo_url: url })), previous_logo_removed: replaced });
        } catch (uploadErr) {
            console.error('Business logo error:', uploadErr.message);
            res.status(500).json({ error: 'Could not save the logo' });
        } finally {
            if (connection) connection.release();
        }
    });
});

router.get('/business/profile', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const row = await loadBusinessFor(connection, req.user.email);
        res.json({ business: businessView(row) });
    } catch (err) {
        console.error('Business profile read error:', err.message);
        res.status(500).json({ error: 'Could not read the company profile' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/business/requests', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const business = await loadBusinessFor(connection, req.user.email);
        if (!business) return res.status(400).json({ error: 'Create the company profile first', code: 'business_profile_first' });
        const body = req.body || {};
        const measured = carriesMeasurements(body);
        if (measured) {
            return res.status(400).json({ error: 'A bulk request records sizes, not people: ' + measured + ' is not stored here', code: 'business_sizes_not_people', params: { field: measured } });
        }
        const garment = String(body.garment_type || '').trim();
        if (!garment) return res.status(400).json({ error: 'What are we making? A garment type is required', code: 'business_garment_required' });
        const quantity = Number(body.quantity);
        if (!Number.isInteger(quantity) || quantity < 1) return res.status(400).json({ error: 'The quantity must be a whole number of units', code: 'business_quantity_whole' });
        const tiers = rules.cleanTiers(body.tiers);
        if (tiers.error) return res.status(400).json({ error: tiers.error });
        const sizes = rules.normaliseSizes(body.size_distribution);
        const total = rules.sizeTotal(sizes);
        if (total > 0 && total !== quantity) {
            return res.status(400).json({ error: 'The size distribution adds up to ' + total + ' but the request is for ' + quantity, code: 'business_size_total_mismatch', params: { total: total, quantity: quantity } });
        }
        const deadline = body.deadline ? String(body.deadline).slice(0, 10) : null;
        if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return res.status(400).json({ error: 'The deadline must be a date, as YYYY-MM-DD', code: 'business_deadline_format' });
        const code = 'LUM-BR-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        const [created] = await connection.execute(
            'INSERT INTO business_requests (code, business_id, garment_type, quantity, tiers, branding, size_distribution, deadline, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [code, business.id, garment.slice(0, 160), quantity, JSON.stringify(tiers.tiers), String(body.branding || '').slice(0, 4000) || null, JSON.stringify(sizes), deadline, 'open']
        );
        const [rows] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [created.insertId]);
        res.status(201).json({ request: await requestDetail(connection, rows[0]), suggested_unit_price: rules.tierPrice(tiers.tiers, quantity) });
    } catch (err) {
        console.error('Business request error:', err.message);
        res.status(500).json({ error: 'Could not record the request' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/business/requests', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const business = await loadBusinessFor(connection, req.user.email);
        if (!business) return res.json({ business: null, requests: [] });
        const [rows] = await connection.execute('SELECT * FROM business_requests WHERE business_id = ? ORDER BY id DESC', [business.id]);
        const requests = [];
        for (const row of rows) requests.push(await requestDetail(connection, row));
        res.json({ business: businessView(business), requests });
    } catch (err) {
        console.error('Business requests read error:', err.message);
        res.status(500).json({ error: 'Could not read the requests' });
    } finally {
        if (connection) connection.release();
    }
});

// The business's own request, scoped by its business id. Another company asking for this
// id gets 404, not somebody else's order.
async function ownRequest(connection, req, res) {
    const id = Number(req.params.id);
    const business = await loadBusinessFor(connection, req.user.email);
    if (!business) { res.status(404).json({ error: 'Request not found', code: 'business_request_not_found' }); return null; }
    const [rows] = await connection.execute('SELECT * FROM business_requests WHERE id = ? AND business_id = ?', [id, business.id]);
    if (!rows[0]) { res.status(404).json({ error: 'Request not found', code: 'business_request_not_found' }); return null; }
    return { business, request: rows[0] };
}

router.get('/business/requests/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await ownRequest(connection, req, res);
        if (!found) return;
        res.json({ request: await requestDetail(connection, found.request) });
    } catch (err) {
        console.error('Business request read error:', err.message);
        res.status(500).json({ error: 'Could not read the request' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/business/requests/:id/accept-quotation', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await ownRequest(connection, req, res);
        if (!found) return;
        const [quotes] = await connection.execute('SELECT * FROM business_quotations WHERE request_id = ?', [found.request.id]);
        if (!quotes[0]) return res.status(409).json({ error: 'No quotation has been sent yet', code: 'business_no_quotation' });
        if (quotes[0].status === 'accepted') return res.status(409).json({ error: 'That quotation is already accepted', code: 'business_quotation_accepted' });
        await connection.execute(
            'UPDATE business_quotations SET status = ?, accepted_at = NOW(), accepted_by = ? WHERE request_id = ?',
            ['accepted', req.user.email, found.request.id]
        );
        const [rows] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [found.request.id]);
        res.json({ request: await requestDetail(connection, rows[0]) });
    } catch (err) {
        console.error('Business accept error:', err.message);
        res.status(500).json({ error: 'Could not accept the quotation' });
    } finally {
        if (connection) connection.release();
    }
});

// The sample decision is the business's own. Approving it is what opens production, and
// asking for changes closes it again.
router.post('/business/requests/:id/sample', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await ownRequest(connection, req, res);
        if (!found) return;
        const decision = String((req.body || {}).decision || '').trim();
        if (decision !== 'approved' && decision !== 'changes_requested') {
            return res.status(400).json({ error: 'The decision is either approved or changes_requested', code: 'business_decision_invalid' });
        }
        const note = String((req.body || {}).note || '').slice(0, 500) || null;
        if (decision === 'changes_requested' && !note) {
            return res.status(400).json({ error: 'Say what needs to change', code: 'business_changes_required' });
        }
        await connection.execute(
            `INSERT INTO business_samples (request_id, status, note, decided_by, decided_at)
             VALUES (?, ?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE status = VALUES(status), note = VALUES(note), decided_by = VALUES(decided_by), decided_at = NOW()`,
            [found.request.id, decision, note, req.user.email]
        );
        const [rows] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [found.request.id]);
        res.json({ request: await requestDetail(connection, rows[0]) });
    } catch (err) {
        console.error('Business sample error:', err.message);
        res.status(500).json({ error: 'Could not record the sample decision' });
    } finally {
        if (connection) connection.release();
    }
});

// ---- admin side ----

router.get('/admin/business/requests', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT r.*, b.company_name, b.owner_email FROM business_requests r
             JOIN business_accounts b ON b.id = r.business_id ORDER BY r.id DESC`
        );
        const requests = [];
        for (const row of rows) {
            const detail = await requestDetail(connection, row);
            detail.company_name = row.company_name;
            detail.owner_email = row.owner_email;
            requests.push(detail);
        }
        res.json({ requests });
    } catch (err) {
        console.error('Admin business list error:', err.message);
        res.status(500).json({ error: 'Could not read the requests' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/admin/business/requests/:id/quotation', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const [rows] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [id]);
        const request = rows[0];
        if (!request) return res.status(404).json({ error: 'Request not found', code: 'business_request_not_found' });
        const body = req.body || {};
        const total = Number(body.total_amount);
        if (!Number.isFinite(total) || total <= 0) return res.status(400).json({ error: 'A quotation needs a total above zero', code: 'business_quote_total_positive' });
        const unit = Number.isFinite(Number(body.unit_price)) && Number(body.unit_price) > 0 ? Number(body.unit_price) : Math.round((total / Number(request.quantity)) * 100) / 100;
        await connection.execute(
            `INSERT INTO business_quotations (request_id, total_amount, unit_price, currency, note, sent_by)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE total_amount = VALUES(total_amount), unit_price = VALUES(unit_price),
                 currency = VALUES(currency), note = VALUES(note), sent_by = VALUES(sent_by),
                 status = 'sent', accepted_at = NULL, accepted_by = NULL, sent_at = NOW()`,
            [id, total, unit, String(body.currency || 'EGP').slice(0, 8), String(body.note || '').slice(0, 500) || null, req.user.email]
        );
        const [fresh] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [id]);
        res.json({ request: await requestDetail(connection, fresh[0]) });
    } catch (err) {
        console.error('Admin business quotation error:', err.message);
        res.status(500).json({ error: 'Could not send the quotation' });
    } finally {
        if (connection) connection.release();
    }
});

// A batch is refused unless the sample is approved. That refusal is the whole point of
// the sample step, so it is checked against the stored decision, not the request body.
// A sample is made by LUMINA and approved by the customer. The operator records that
// it went out; the decision stays with the business that has to wear the result.
router.post('/admin/business/requests/:id/sample-sent', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const [rows] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [id]);
        if (!rows[0]) return res.status(404).json({ error: 'Request not found', code: 'business_request_not_found' });
        const note = String((req.body || {}).note || '').slice(0, 500) || null;
        await connection.execute(
            `INSERT INTO business_samples (request_id, status, note, decided_by, decided_at)
             VALUES (?, 'requested', ?, ?, NOW())
             ON DUPLICATE KEY UPDATE status = IF(status = 'approved', status, 'requested'), note = VALUES(note), decided_at = NOW()`,
            [id, note, req.user.email]
        );
        const [fresh] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [id]);
        res.json({ request: await requestDetail(connection, fresh[0]) });
    } catch (err) {
        console.error('Admin sample sent error:', err.message);
        res.status(500).json({ error: 'Could not record the sample' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/admin/business/requests/:id/batches', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const [rows] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [id]);
        const request = rows[0];
        if (!request) return res.status(404).json({ error: 'Request not found', code: 'business_request_not_found' });
        const [samples] = await connection.execute('SELECT * FROM business_samples WHERE request_id = ?', [id]);
        const state = rules.sampleState(samples[0]);
        if (!state.can_start) {
            return res.status(409).json({ error: 'Nothing goes into production before the sample is approved: ' + state.label, code: 'business_sample_not_approved', params: { state: state.label } });
        }
        const [existing] = await connection.execute('SELECT * FROM business_batches WHERE request_id = ? ORDER BY batch_number ASC', [id]);
        const batch = rules.batchState(request, existing);
        const units = Number((req.body || {}).units);
        if (!Number.isInteger(units) || units < 1) return res.status(400).json({ error: 'A batch needs a whole number of units', code: 'business_batch_whole' });
        if (units > batch.remaining) {
            return res.status(400).json({ error: 'That batch is larger than what is left: ' + batch.remaining + ' unit(s) remaining', code: 'business_batch_too_large', params: { remaining: batch.remaining } });
        }
        const batchNumber = existing.length + 1;
        const [created] = await connection.execute(
            'INSERT INTO business_batches (request_id, batch_number, units, note, recorded_by) VALUES (?, ?, ?, ?, ?)',
            [id, batchNumber, units, String((req.body || {}).note || '').slice(0, 500) || null, req.user.email]
        );
        const codes = rules.unitCodes(request.code, batchNumber, units);
        const sizes = parseJson(request.size_distribution, {});
        const sizePlan = [];
        for (const size of rules.SIZES) {
            for (let i = 0; i < Number(sizes[size] || 0); i++) sizePlan.push(size);
        }
        let index = 0;
        for (const code of codes) {
            await connection.execute(
                'INSERT INTO business_units (request_id, batch_id, unit_code, size_label) VALUES (?, ?, ?, ?)',
                [id, created.insertId, code, sizePlan[index] || null]
            );
            index += 1;
        }
        const [fresh] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [id]);
        res.status(201).json({ request: await requestDetail(connection, fresh[0]), batch: { batch_number: batchNumber, units, unit_codes: codes } });
    } catch (err) {
        console.error('Admin business batch error:', err.message);
        res.status(500).json({ error: 'Could not record the batch' });
    } finally {
        if (connection) connection.release();
    }
});

// Traceability: one unit code back to its request, batch and size.
router.get('/admin/business/units/:code', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT u.*, r.code AS request_code, r.garment_type, r.quantity, r.deadline, b.batch_number, b.delivered_at, ba.company_name
             FROM business_units u
             JOIN business_requests r ON r.id = u.request_id
             JOIN business_batches b ON b.id = u.batch_id
             JOIN business_accounts ba ON ba.id = r.business_id
             WHERE u.unit_code = ?`,
            [String(req.params.code || '').trim().toUpperCase()]
        );
        if (!rows[0]) return res.status(404).json({ error: 'No unit carries that code', code: 'business_unit_code_unknown' });
        const row = rows[0];
        res.json({
            unit: {
                unit_code: row.unit_code,
                size_label: row.size_label,
                request_code: row.request_code,
                garment_type: row.garment_type,
                company_name: row.company_name,
                batch_number: row.batch_number,
                delivered_at: row.delivered_at,
                quantity: Number(row.quantity),
                deadline: row.deadline ? rules.dayText(row.deadline) : null
            }
        });
    } catch (err) {
        console.error('Business unit lookup error:', err.message);
        res.status(500).json({ error: 'Could not read the unit' });
    } finally {
        if (connection) connection.release();
    }
});

// Cleanup for verification data: an admin can remove one request and everything under
// it. The units go with it; nothing outside the request is touched.
router.delete('/admin/business/requests/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const [rows] = await connection.execute('SELECT * FROM business_requests WHERE id = ?', [id]);
        if (!rows[0]) return res.status(404).json({ error: 'Request not found', code: 'business_request_not_found' });
        const counts = {};
        for (const table of ['business_units', 'business_batches', 'business_samples', 'business_quotations']) {
            const [out] = await connection.execute('DELETE FROM ' + table + ' WHERE request_id = ?', [id]);
            counts[table] = out.affectedRows;
        }
        await connection.execute('DELETE FROM business_requests WHERE id = ?', [id]);
        res.json({ removed: { request: { id, code: rows[0].code }, rows: counts } });
    } catch (err) {
        console.error('Admin business delete error:', err.message);
        res.status(500).json({ error: 'Could not remove the request' });
    } finally {
        if (connection) connection.release();
    }
});

// Removing a company profile, for cleanup: refused while it still has requests, so a
// delete can never take real history with it by accident.
router.delete('/admin/business/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const [rows] = await connection.execute('SELECT * FROM business_accounts WHERE id = ?', [id]);
        const business = rows[0];
        if (!business) return res.status(404).json({ error: 'Company not found', code: 'business_company_not_found' });
        const [requests] = await connection.execute('SELECT COUNT(*) AS n FROM business_requests WHERE business_id = ?', [id]);
        if (Number(requests[0].n) > 0) {
            return res.status(409).json({ error: 'That company still has ' + requests[0].n + ' request(s). Remove the requests first.', code: 'business_company_has_requests', params: { count: requests[0].n } });
        }
        await connection.execute('DELETE FROM business_accounts WHERE id = ?', [id]);
        // The company's logo goes with the company.
        const logoRemoved = business.logo_url ? await media.destroyUrl(business.logo_url) : false;
        res.json({ removed: { company: business.company_name, owner_email: business.owner_email }, logo_removed: logoRemoved });
    } catch (err) {
        console.error('Admin business delete error:', err.message);
        res.status(500).json({ error: 'Could not remove the company' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, schemaReport };
