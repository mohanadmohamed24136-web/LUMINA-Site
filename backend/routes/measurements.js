// Measurement sheets for made-to-measure pieces.
//
// Three things live here for now: the schema guard, the field definitions the
// measure page renders from, and the helper that decides whether a piece may be
// ordered at all. The routes that write a sheet arrive on top of this.
//
// Why the field list is served rather than hard-coded in the page: a second
// garment type (a dress, a galabiya) becomes a data change, not a new page.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const UNIT = 'cm';
const STEP = 0.5;
const TOLERANCE_CM = 1;
const FIT_OPTIONS = ['slim', 'regular', 'relaxed'];
const METHODS = ['tape', 'garment'];

// kind: circumference is doubled when measured flat on a garment the customer
// owns; length is read straight off the tape.
const GARMENTS = {
    tshirt: {
        key: 'tshirt',
        label_en: 'T-shirt',
        label_ar: 'تي شيرت',
        fields: [
            {
                key: 'chest', kind: 'circumference', required: true,
                label_en: 'Chest', label_ar: 'الصدر',
                hint_en: 'Around the fullest part of the chest, tape level under the arms.',
                hint_ar: 'حول أوسع جزء من الصدر، والشريط مستوي تحت الإبطين.',
                min: 60, max: 180
            },
            {
                key: 'shoulder', kind: 'length', required: true,
                label_en: 'Shoulder', label_ar: 'الكتف',
                hint_en: 'Seam to seam across the back, shoulder point to shoulder point.',
                hint_ar: 'من خط الكتف لخط الكتف من ناحية الظهر.',
                min: 30, max: 65
            },
            {
                key: 'length', kind: 'length', required: true,
                label_en: 'Length', label_ar: 'الطول',
                hint_en: 'From the high point of the shoulder straight down to the hem.',
                hint_ar: 'من أعلى نقطة في الكتف لأسفل حتى طرف التي شيرت.',
                min: 45, max: 95
            },
            {
                key: 'sleeve', kind: 'length', required: true,
                label_en: 'Sleeve', label_ar: 'الكم',
                hint_en: 'From the shoulder point to the sleeve hem, short sleeve.',
                hint_ar: 'من نقطة الكتف حتى طرف الكم القصير.',
                min: 12, max: 40
            },
            {
                key: 'bicep', kind: 'circumference', required: true,
                label_en: 'Upper arm', label_ar: 'محيط الذراع',
                hint_en: 'Around the upper arm at its widest point, arm relaxed.',
                hint_ar: 'حول أعلى الذراع عند أوسع نقطة والذراع مرتاح.',
                min: 20, max: 60
            },
            {
                key: 'neck', kind: 'circumference', required: true,
                label_en: 'Neck', label_ar: 'الرقبة',
                hint_en: 'Around the base of the neck, one finger of room.',
                hint_ar: 'حول قاعدة الرقبة مع ترك مسافة إصبع.',
                min: 30, max: 55
            }
        ]
    }
};

function garmentOrNull(key) {
    const wanted = String(key === undefined || key === null || key === '' ? 'tshirt' : key).toLowerCase();
    return Object.prototype.hasOwnProperty.call(GARMENTS, wanted) ? GARMENTS[wanted] : null;
}

// Public: the measure page has to render before anyone signs in is decided.
router.get('/measurements/fields', (req, res) => {
    const garment = garmentOrNull(req.query.garment);
    if (!garment) return res.status(404).json({ error: 'Unknown garment type' });
    res.json({
        garment: garment.key,
        label_en: garment.label_en,
        label_ar: garment.label_ar,
        fields: garment.fields,
        unit: UNIT,
        step: STEP,
        toleranceCm: TOLERANCE_CM,
        fitOptions: FIT_OPTIONS,
        methods: METHODS
    });
});

// --- schema -------------------------------------------------------------
// Idempotent, in the same shape as the boot block in api.js: read the columns,
// add what is missing, create the tables if they are absent.

const COLUMN_GROUPS = [
    ['products', [
        ['product_type', "VARCHAR(24) NOT NULL DEFAULT 'stock'"],
        ['lead_time_days', 'INT DEFAULT NULL'],
        ['fit_options', 'VARCHAR(120) DEFAULT NULL']
    ]],
    ['orders', [
        ['deposit_amount', 'DECIMAL(10,2) DEFAULT NULL'],
        ['deposit_paid', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['deposit_paid_at', 'DATETIME DEFAULT NULL'],
        ['balance_amount', 'DECIMAL(10,2) DEFAULT NULL'],
        ['delivered_at', 'DATETIME DEFAULT NULL']
    ]],
    ['cart_items', [
        ['measurement_profile_id', 'INT DEFAULT NULL']
    ]],
    ['order_items', [
        ['measurement_profile_id', 'INT DEFAULT NULL'],
        ['deposit_paid', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['sheet_status', "VARCHAR(16) NOT NULL DEFAULT 'pending'"]
    ]]
];

const TABLES = [
    `CREATE TABLE IF NOT EXISTS measurement_profiles (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_email VARCHAR(255) NOT NULL,
        garment_type VARCHAR(32) NOT NULL,
        method VARCHAR(16) NOT NULL,
        unit VARCHAR(8) NOT NULL DEFAULT 'cm',
        values_json JSON NOT NULL,
        ai_json JSON,
        flags_json JSON,
        fit_preference VARCHAR(16),
        height_cm SMALLINT,
        status VARCHAR(24) NOT NULL DEFAULT 'draft',
        reviewer_email VARCHAR(255),
        review_note TEXT,
        reviewed_at DATETIME,
        version INT NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_owner (user_email, garment_type, status),
        INDEX idx_queue (status, created_at)
    )`,
    `CREATE TABLE IF NOT EXISTS measurement_media (
        id INT AUTO_INCREMENT PRIMARY KEY,
        profile_id INT NOT NULL,
        kind VARCHAR(16) NOT NULL,
        public_id VARCHAR(255) NOT NULL,
        bytes INT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        delete_after DATE NOT NULL,
        deleted_at DATETIME,
        FOREIGN KEY (profile_id) REFERENCES measurement_profiles(id) ON DELETE CASCADE,
        INDEX idx_retention (delete_after, deleted_at)
    )`,
    `CREATE TABLE IF NOT EXISTS measurement_snapshots (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_item_id INT NOT NULL,
        profile_id INT NOT NULL,
        user_email VARCHAR(255) NOT NULL,
        garment_type VARCHAR(32) NOT NULL,
        values_json JSON NOT NULL,
        fit_preference VARCHAR(16),
        reviewer_email VARCHAR(255),
        approved_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_item (order_item_id),
        FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS garment_checks (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_item_id INT NOT NULL,
        values_json JSON NOT NULL,
        tolerance_cm DECIMAL(4,2) NOT NULL DEFAULT 1.00,
        passed TINYINT(1) NOT NULL,
        measured_by VARCHAR(255),
        measured_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        note TEXT,
        UNIQUE KEY uniq_item (order_item_id),
        FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS fit_cases (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_item_id INT NOT NULL,
        user_email VARCHAR(255) NOT NULL,
        kind VARCHAR(24) NOT NULL,
        reason TEXT,
        free_adjustment TINYINT(1) NOT NULL DEFAULT 0,
        status VARCHAR(24) NOT NULL DEFAULT 'open',
        cost_egp DECIMAL(10,2),
        opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        first_reply_at DATETIME,
        sla_due_at DATETIME NOT NULL,
        resolved_at DATETIME,
        INDEX idx_open (status, sla_due_at),
        FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE
    )`
];

// The last run's report. A failed ALTER used to disappear into the boot log,
// which nobody reads on a serverless host, so the outcome is kept where an
// administrator can ask for it and summarised on /api/health.
let lastSchemaReport = { state: 'pending', startedAt: null, applied: [], present: [], failed: [] };

// Called by the boot block when it fails before or during this check, so the
// reason survives the catch that keeps the API alive.
function noteSchemaFailure(err) {
    lastSchemaReport.state = 'error';
    lastSchemaReport.errorCode = (err && (err.code || err.errno)) || 'unknown';
    lastSchemaReport.errorMessage = err && err.message ? String(err.message).slice(0, 300) : 'unknown';
    lastSchemaReport.finishedAt = new Date().toISOString();
}

async function ensureMeasurementSchema(connection) {
    const report = { state: 'running', startedAt: new Date().toISOString(), applied: [], present: [], failed: [] };
    lastSchemaReport = report;
    for (const [table, columns] of COLUMN_GROUPS) {
        let present = [];
        try {
            const [rows] = await connection.execute('SHOW COLUMNS FROM `' + table + '`');
            present = rows.map((row) => row.Field);
        } catch (err) {
            report.failed.push({ target: table, error: err.message });
            console.error('measurements: cannot read ' + table + ': ' + err.message);
            continue;
        }
        for (const [name, definition] of columns) {
            if (present.includes(name)) {
                report.present.push(table + '.' + name);
                continue;
            }
            try {
                await connection.execute('ALTER TABLE `' + table + '` ADD COLUMN `' + name + '` ' + definition);
                report.applied.push(table + '.' + name);
                console.log('measurements: added ' + table + '.' + name);
            } catch (err) {
                report.failed.push({ target: table + '.' + name, error: err.message });
                console.error('measurements: could not add ' + table + '.' + name + ': ' + err.message);
            }
        }
    }
    for (const ddl of TABLES) {
        const name = (ddl.match(/CREATE TABLE IF NOT EXISTS\s+(\w+)/) || [])[1] || 'table';
        try {
            await connection.execute(ddl);
            report.present.push(name);
        } catch (err) {
            report.failed.push({ target: name, error: err.message });
            console.error('measurements: could not create ' + name + ': ' + err.message);
        }
    }
    report.state = report.failed.length === 0 ? 'done' : 'partial';
    report.finishedAt = new Date().toISOString();
    lastSchemaReport = report;
    return report;
}

// Serverless hosts freeze an instance as soon as it answers, so a migration
// started at boot can be suspended half way and never finish. This runs the same
// check once per process, awaited by whoever needs the tables, and remembers the
// outcome: after the first success it costs nothing.
let schemaPromise = null;

async function ensureSchemaOnce() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            let connection;
            try {
                connection = await pool.getConnection();
                return await ensureMeasurementSchema(connection);
            } catch (err) {
                noteSchemaFailure(err);
                return lastSchemaReport;
            } finally {
                if (connection) connection.release();
            }
        })();
    }
    return schemaPromise;
}

function schemaReport() {
    return lastSchemaReport;
}

// --- the rule -----------------------------------------------------------
// A made-to-measure piece cannot be ordered from a sheet that is missing,
// somebody else's, for another garment, or still a draft. Returns the sheet so
// the caller can snapshot its numbers.
async function measurementReady(connection, userEmail, profileId, garmentType) {
    const id = parseInt(profileId, 10);
    if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, error: 'This piece is cut to your measurements, so it needs a measurement sheet first.' };
    }
    const [rows] = await connection.execute(
        'SELECT id, user_email, garment_type, status FROM measurement_profiles WHERE id = ?',
        [id]
    );
    if (rows.length === 0) return { ok: false, error: 'That measurement sheet was not found.' };
    const sheet = rows[0];
    if (String(sheet.user_email).toLowerCase() !== String(userEmail || '').toLowerCase()) {
        return { ok: false, error: 'That measurement sheet belongs to another account.' };
    }
    if (garmentType && sheet.garment_type !== garmentType) {
        return { ok: false, error: 'That measurement sheet is for a different garment.' };
    }
    if (sheet.status !== 'submitted' && sheet.status !== 'cleared') {
        return { ok: false, error: 'Finish and submit the measurement sheet first.' };
    }
    return { ok: true, sheet };
}

// Readiness probe for the measurement schema: runs the check if this process has
// not run it yet and reports the outcome. Idempotent, and after the first success
// it answers from memory without touching the database.
router.get('/measurements/ready', async (req, res) => {
    const report = await ensureSchemaOnce();
    res.status(report.state === 'done' ? 200 : 503).json({
        ready: report.state === 'done',
        state: report.state,
        applied: report.applied.length,
        failed: report.failed.length,
        errorCode: report.errorCode || null
    });
});

// Admin only: what the boot check found, so a failed migration is visible
// instead of buried in a log line on a host that keeps no log.
router.get('/admin/measurements/schema', requireAdmin, (req, res) => {
    const report = schemaReport();
    if (!report) return res.status(503).json({ error: 'The schema check has not run yet' });
    res.json(report);
});

module.exports = {
    router,
    ensureMeasurementSchema,
    ensureSchemaOnce,
    schemaReport,
    noteSchemaFailure,
    measurementReady,
    garmentOrNull,
    GARMENTS
};
