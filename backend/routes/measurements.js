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
// Garment field sets, fit options and the confidence vocabulary live in one
// module so a new garment is a data change and the rules can be tested alone.
const fitRules = require('../lib/measurement-fit');
const fitIntel = require('../lib/fit-intel');
const provenance = require('../lib/field-provenance');
const { codeOf } = require('../lib/http-errors');
const {
    UNIT, STEP, TOLERANCE_CM, METHODS, FIT_OPTIONS, FIT_LABELS,
    GARMENTS, garmentList, confidenceForSheet, versionSource,
    FEEDBACK_RESULTS, FEEDBACK_LABELS, validateFeedback
} = fitRules;

const garmentOrNull = fitRules.garmentOrNull;

// Public: the measure page has to render before anyone signs in is decided.
// The fit passport: one page per customer, pulling the numbers, where each came from,
// what they have done over time, and what the delivered pieces said. Nothing is summarised
// into a score, and a number with no mark says it has none.
router.get('/fit-passport', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [sheets] = await connection.execute(
            'SELECT * FROM measurement_profiles WHERE LOWER(user_email) = ? ORDER BY created_at ASC',
            [String(req.user.email).toLowerCase()]
        );
        const marksBySheet = await readMarks(connection, sheets.map((row) => row.id));
        const passport = [];
        for (const sheet of sheets) {
            const versions = await safeVersions(connection, sheet.id);
            const feedback = await safeFeedback(connection, sheet.id);
            const garment = garmentOrNull(sheet.garment_type);
            const history = fitIntel.historyByField(garment, versions);
            passport.push({
                sheet: {
                    id: sheet.id,
                    garment_type: sheet.garment_type,
                    garment_label: garment ? garment.label_en : null,
                    version: Number(sheet.version || 0),
                    status: sheet.status,
                    height_cm: sheet.height_cm === null || sheet.height_cm === undefined ? null : Number(sheet.height_cm),
                    fit_preference: sheet.fit_preference || null,
                    updated_at: sheet.updated_at || null
                },
                fields: provenance.fieldView(garment, parseValues(sheet.values_json), marksBySheet[sheet.id] || []),
                history: {
                    versions: history.version_count,
                    note: history.version_count > 1
                        ? 'Every version on this sheet, oldest first.'
                        : 'One version only, so there is nothing to compare yet.',
                    fields: history.fields.map((field) => ({ key: field.key, label: field.label, latest: field.latest, changes: field.changes }))
                },
                feedback: fitIntel.compareWithFeedback(garment, versions, feedback),
                // What is still missing, said in words: a field with no number is the
                // reason a piece cannot be cut, so it is named rather than left blank.
                missing: (provenance.fieldView(garment, parseValues(sheet.values_json), marksBySheet[sheet.id] || []))
                    .filter((field) => field.value === null)
                    .map((field) => ({
                        key: field.key,
                        label: field.label,
                        label_ar: field.label_ar,
                        note: 'No number recorded for this measurement, so nothing is cut from it.',
                        note_ar: 'لا يوجد رقم مسجّل لهذا المقاس، فلا يُقص منه شيء.'
                    })),
                completeness: (() => {
                    const all = provenance.fieldView(garment, parseValues(sheet.values_json), marksBySheet[sheet.id] || []);
                    const have = all.filter((field) => field.value !== null).length;
                    return {
                        recorded: have,
                        total: all.length,
                        confirmed: all.filter((field) => field.designer_confirmed).length,
                        sentence: have + ' of ' + all.length + ' measurements recorded, '
                            + all.filter((field) => field.designer_confirmed).length + ' confirmed by a designer.',
                        sentence_ar: have + ' من ' + all.length + ' مقاسًا مسجّلًا، وأكّد المصمم '
                            + all.filter((field) => field.designer_confirmed) + '.'
                    };
                })()
            });
        }
        res.json({
            sheets: passport,
            note: passport.length
                ? 'Each number carries its own source. Where a number has no source recorded, this page says so rather than calling it measured.'
                : 'No measurement sheet on this account yet.',
            note_ar: passport.length
                ? 'كل رقم يحمل مصدره. وحين لا يكون لرقم مصدر مسجّل، تقول هذه الصفحة ذلك بدلًا من اعتباره مقيسًا.'
                : 'لا توجد ورقة مقاسات على هذا الحساب بعد.'
        });
    } catch (err) {
        console.error('Fit passport error:', err.message);
        res.status(500).json({ error: 'Could not read the fit passport', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/measurements/fields', (req, res) => {
    const garment = garmentOrNull(req.query.garment);
    if (!garment) return res.status(404).json({ error: 'Unknown garment type', code: 'measure_garment_unknown' });
    res.json({
        garment: garment.key,
        label_en: garment.label_en,
        label_ar: garment.label_ar,
        fields: garment.fields,
        unit: UNIT,
        step: STEP,
        toleranceCm: TOLERANCE_CM,
        fitOptions: FIT_OPTIONS,
        fitLabels: FIT_LABELS,
        methods: METHODS,
        garments: garmentList()
    });
});

// --- schema -------------------------------------------------------------
// Idempotent, in the same shape as the boot block in api.js: read the columns,
// add what is missing, create the tables if they are absent.

const COLUMN_GROUPS = [
    ['measurement_profiles', [
        ['confirmed_at', 'DATETIME DEFAULT NULL'],
        ['source', "VARCHAR(24) NOT NULL DEFAULT 'customer_entered'"],
        ['superseded_by', 'INT DEFAULT NULL']
    ]],
    ['products', [
        ['product_type', "VARCHAR(24) NOT NULL DEFAULT 'stock'"],
        ['garment_type', "VARCHAR(32) NOT NULL DEFAULT 'tshirt'"],
        ['lead_time_days', 'INT DEFAULT NULL'],
        ['fit_options', 'VARCHAR(120) DEFAULT NULL']
    ]],
    ['orders', [
        ['deposit_amount', 'DECIMAL(10,2) DEFAULT NULL'],
        ['deposit_paid', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['deposit_paid_at', 'DATETIME DEFAULT NULL'],
        ['deposit_method', 'VARCHAR(24) DEFAULT NULL'],
        ['balance_amount', 'DECIMAL(10,2) DEFAULT NULL'],
        ['delivered_at', 'DATETIME DEFAULT NULL']
    ]],
    ['cart_items', [
        ['measurement_profile_id', 'INT DEFAULT NULL']
    ]],
    ['measurement_profiles', [
        ['review_fields_json', 'TEXT']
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
    )`,
    // Every saved version of a sheet. The profile row holds the current numbers;
    // this holds what was true before, so an order can point at the version it was
    // cut from and a customer can see what they changed.
    `CREATE TABLE IF NOT EXISTS measurement_versions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        profile_id INT NOT NULL,
        version INT NOT NULL,
        values_json JSON NOT NULL,
        fit_preference VARCHAR(16),
        height_cm SMALLINT,
        source VARCHAR(24) NOT NULL DEFAULT 'customer_entered',
        confirmed_at DATETIME DEFAULT NULL,
        changed_by VARCHAR(255) NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_profile_version (profile_id, version),
        INDEX idx_profile_created (profile_id, created_at),
        FOREIGN KEY (profile_id) REFERENCES measurement_profiles(id) ON DELETE CASCADE
    )`,
    // The blueprint's four post-delivery questions, tied to the garment and to the
    // exact version of the sheet the piece was made from.
    // One mark per field: where the number came from, when it was confirmed, and what the
    // studio did with it. A number without a mark is reported as having no source rather
    // than being called measured.
    `CREATE TABLE IF NOT EXISTS measurement_field_marks (
        id INT AUTO_INCREMENT PRIMARY KEY,
        profile_id INT NOT NULL,
        field_key VARCHAR(64) NOT NULL,
        source VARCHAR(24) NOT NULL,
        confirmed_at DATETIME DEFAULT NULL,
        review_status VARCHAR(16) NOT NULL DEFAULT 'unreviewed',
        note VARCHAR(300) DEFAULT NULL,
        recorded_by VARCHAR(255) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_field (profile_id, field_key),
        FOREIGN KEY (profile_id) REFERENCES measurement_profiles(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS measurement_feedback (
        id INT AUTO_INCREMENT PRIMARY KEY,
        profile_id INT NOT NULL,
        profile_version INT NOT NULL,
        order_item_id INT DEFAULT NULL,
        garment_type VARCHAR(32) NOT NULL,
        user_email VARCHAR(255) NOT NULL,
        fit_result VARCHAR(16) NOT NULL,
        areas_json JSON,
        length_ok TINYINT(1) DEFAULT NULL,
        would_repeat TINYINT(1) DEFAULT NULL,
        note TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_item (order_item_id),
        INDEX idx_owner (user_email, created_at),
        INDEX idx_profile (profile_id, profile_version),
        FOREIGN KEY (profile_id) REFERENCES measurement_profiles(id) ON DELETE CASCADE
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
            report.failed.push({ target: table, error: codeOf(err) });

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
                report.failed.push({ target: table + '.' + name, error: codeOf(err) });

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
            report.failed.push({ target: name, error: codeOf(err) });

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
        return { ok: false, error: 'This piece is cut to your measurements, so it needs a measurement sheet first.', code: 'measure_sheet_required' };
    }
    const [rows] = await connection.execute(
        // The caller snapshots the numbers and the fit, so they come back with the row.
        // The version travels with the sheet: the order agreement records which
        // version of the numbers the piece is cut from.
        'SELECT id, version, user_email, garment_type, status, values_json, fit_preference FROM measurement_profiles WHERE id = ?',
        [id]
    );
    if (rows.length === 0) return { ok: false, error: 'That measurement sheet was not found.', code: 'measure_sheet_not_found' };
    const sheet = rows[0];
    if (String(sheet.user_email).toLowerCase() !== String(userEmail || '').toLowerCase()) {
        return { ok: false, error: 'That measurement sheet belongs to another account.', code: 'measure_sheet_other_account' };
    }
    if (garmentType && sheet.garment_type !== garmentType) {
        return { ok: false, error: 'That measurement sheet is for a different garment.', code: 'measure_sheet_other_garment' };
    }
    if (sheet.status !== 'submitted' && sheet.status !== 'cleared') {
        return { ok: false, error: 'Finish and submit the measurement sheet first.', code: 'measure_sheet_unfinished' };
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

// The sheet a piece is cut from: numbers, fit, the reviewer's note, and whether the
// deposit is in. The designer who owns the item sees this, or an admin. No customer
// contact, no address, no photos.
router.get('/designer/order-items/:id/cutsheet', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const itemId = parseInt(req.params.id, 10);
        if (!Number.isInteger(itemId)) return res.status(400).json({ error: 'An order item id is required' });
        const [rows] = await connection.execute(
            `SELECT i.id, i.product_name, i.quantity, i.designerEmail, i.sheet_status, i.deposit_paid,
                    o.order_id, o.status AS order_status, o.deposit_amount, o.deposit_paid AS order_deposit_paid,
                    s.values_json, s.fit_preference, s.approved_at, s.garment_type,
                    p.lead_time_days, p.fit_options
             FROM order_items i
             JOIN orders o ON o.id = i.order_id
             LEFT JOIN measurement_snapshots s ON s.order_item_id = i.id
             LEFT JOIN products p ON p.id = i.product_id
             WHERE i.id = ?`,
            [itemId]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Order item not found' });
        const row = rows[0];
        const isOwner = String(row.designerEmail || '').toLowerCase() === String(req.user.email || '').toLowerCase();
        if (!isOwner && req.user.role !== 'admin') return res.status(404).json({ error: 'Order item not found' });
        if (!row.values_json) {
            return res.status(404).json({ error: 'This piece has no measurement sheet: it is a stock item' });
        }
        const values = typeof row.values_json === 'string' ? JSON.parse(row.values_json) : row.values_json;
        // The workshop reads names, not storage keys: "Upper arm", not "bicep". The
        // order follows the garment's own field list so it reads the same way every
        // time, and anything stored that the list does not know is still shown at
        // the end rather than dropped.
        const garment = garmentOrNull(row.garment_type);
        const cutRows = (garment ? garment.fields : []).map((field) => ({
            key: field.key,
            label: field.label_en,
            // The designer cutting the piece may read Arabic, so the sheet carries the
            // field's Arabic name beside the English one rather than one or the other.
            label_ar: field.label_ar,
            value: values[field.key]
        }));
        Object.keys(values).forEach((key) => {
            if (!cutRows.some((r) => r.key === key)) cutRows.push({ key, label: key, value: values[key] });
        });
        res.json({
            order_id: row.order_id,
            product_name: row.product_name,
            quantity: row.quantity,
            garment_type: row.garment_type,
            numbers: values,
            rows: cutRows,
            fit: row.fit_preference,
            fit_options: row.fit_options,
            lead_time_days: row.lead_time_days,
            frozen_at: row.approved_at,
            sheet_status: row.sheet_status,
            deposit_paid: Boolean(Number(row.order_deposit_paid)) || Boolean(Number(row.deposit_paid)),
            deposit_amount: row.deposit_amount,
            can_cut: row.sheet_status === 'cleared' && (Boolean(Number(row.order_deposit_paid)) || Boolean(Number(row.deposit_paid)))
        });
    } catch (err) {
        console.error('Cut sheet error:', err.message);
        res.status(500).json({ error: 'Could not read the cut sheet' });
    } finally {
        if (connection) connection.release();
    }
});

// Admin only: the review queue. Exception first: sheets the estimator flagged, then
// sheets with no estimates at all, then everything else, oldest first inside each.
router.get('/admin/measurements', requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const wanted = req.query.status ? String(req.query.status) : 'submitted';
        const [rows] = await connection.execute(
            `SELECT p.*, u.username
             FROM measurement_profiles p
             LEFT JOIN users u ON u.email = p.user_email
             WHERE p.status = ?
             ORDER BY p.updated_at ASC
             LIMIT 200`,
            [wanted]
        );
        // What the numbers have done on each sheet, so the reviewer decides with the
        // history in front of them instead of opening every sheet to look.
        const ids = rows.map((row) => row.id);
        const versionsByProfile = {};
        const feedbackByProfile = {};
        if (ids.length) {
            const marks = ids.map(() => '?').join(',');
            const [allVersions] = await connection.execute(
                'SELECT profile_id, version, values_json, source, changed_by, created_at FROM measurement_versions WHERE profile_id IN (' + marks + ') ORDER BY version ASC',
                ids
            );
            for (const version of allVersions) {
                versionsByProfile[version.profile_id] = versionsByProfile[version.profile_id] || [];
                versionsByProfile[version.profile_id].push(version);
            }
            const [allFeedback] = await connection.execute(
                'SELECT profile_id, order_item_id, profile_version, fit_result, areas_json, length_ok, would_repeat, note, created_at FROM measurement_feedback WHERE profile_id IN (' + marks + ')',
                ids
            );
            for (const entry of allFeedback) {
                feedbackByProfile[entry.profile_id] = feedbackByProfile[entry.profile_id] || [];
                feedbackByProfile[entry.profile_id].push(entry);
            }
        }

        const marksBySheet = await readMarks(connection, ids);
        const queue = rows.map((row) => {
            const profile = sheetWithConfidence(row);
            profile.fields = provenance.fieldView(garmentOrNull(row.garment_type), parseValues(row.values_json), marksBySheet[row.id] || []);
            const flags = profile.flags || {};
            const questions = Array.isArray(flags.questions) ? flags.questions : [];
            const contested = Array.isArray(flags.contested) ? flags.contested : [];
            const garment = garmentOrNull(row.garment_type);
            const sheetVersions = versionsByProfile[row.id] || [];
            const history = fitIntel.historyByField(garment, sheetVersions);
            const fitFlags = fitIntel.flagUnusualChanges(history);
            const consistency = fitIntel.checkConsistency(garment, row.values_json, row.height_cm);
            const suggestion = fitIntel.remeasureSuggestion(fitFlags, consistency);
            const comparison = fitIntel.compareWithFeedback(garment, sheetVersions, feedbackByProfile[row.id] || []);
            return Object.assign(profile, {
                fit: {
                    versions: history.version_count,
                    flagged: fitFlags.length,
                    problems: consistency.problems.length,
                    remeasure_needed: suggestion.needed,
                    remeasure_fields: suggestion.fields,
                    remeasure_note: suggestion.customer_note || null,
                    feedback_summary: comparison.summary
                },
                username: row.username || null,
                user_email: row.user_email,
                questions: questions,
                contested: contested,
                hasEstimates: Boolean(profile.estimates),
                asked_fields: row.review_fields_json ? JSON.parse(row.review_fields_json) : [],
                risk: questions.length > 0 ? 'flagged' : (profile.estimates ? 'quiet' : 'no-photos'),
                waiting_minutes: Math.round((Date.now() - new Date(row.created_at).getTime()) / 60000)
            });
        });
        const order = { flagged: 0, 'no-photos': 1, quiet: 2 };
        queue.sort((a, b) => (order[a.risk] - order[b.risk]) || (b.waiting_minutes - a.waiting_minutes));
        res.json({ count: queue.length, sheets: queue });
    } catch (err) {
        console.error('Review queue error:', err.message);
        res.status(500).json({ error: 'Could not read the queue' });
    } finally {
        if (connection) connection.release();
    }
});

// Admin only: clear, flag or hold a sheet. Clearing is what unlocks the cutting
// table for every order item cut from this sheet.
router.put('/admin/measurements/:id/review', requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(400).json({ error: 'Unknown sheet' });
        const decision = String(req.body.decision || '');
        const note = String(req.body.note || '').trim().slice(0, 1000);
        if (!['clear', 'flag', 'hold', 're_measure'].includes(decision)) {
            return res.status(400).json({ error: 'Choose clear, flag, hold or re_measure' });
        }
        if (decision !== 'clear' && !note) {
            return res.status(400).json({ error: 'Say what is wrong: the note is what the customer is asked about' });
        }

        const [rows] = await connection.execute('SELECT id, status, garment_type FROM measurement_profiles WHERE id = ?', [sheetId]);
        if (rows.length === 0) return res.status(404).json({ error: 'Sheet not found' });

        // A re-measure asks for the specific numbers, not the whole form. The reviewer
        // names them here and the customer is shown only those.
        let reviewFields = null;
        if (decision === 're_measure') {
            const garment = garmentOrNull(rows[0].garment_type);
            const known = garment ? garment.fields.map((f) => f.key) : [];
            const asked = Array.isArray(req.body.fields) ? req.body.fields.map((f) => String(f)).filter((f) => known.includes(f)) : [];
            if (asked.length === 0) {
                return res.status(400).json({ error: 'Name the measurement(s) to ask about: the customer is only shown those' });
            }
            reviewFields = JSON.stringify(Array.from(new Set(asked)));
        }

        const nextStatus = decision === 'clear' ? 'cleared' : (decision === 're_measure' ? 're_measure' : 'flagged');
        await connection.execute(
            'UPDATE measurement_profiles SET status = ?, reviewer_email = ?, review_note = ?, review_fields_json = ?, reviewed_at = NOW() WHERE id = ?',
            [nextStatus, req.user.email, note || null, reviewFields, sheetId]
        );
        // The decision lands on the numbers themselves. A re-measure marks the fields it
        // asks about; a hold or a flag marks them all, because the whole sheet is stopped.
        if (decision === 're_measure') {
            await setReviewStatus(connection, sheetId, JSON.parse(reviewFields || '[]'), 're_measure');
        } else {
            const allFields = (garment ? garment.fields.map((f) => f.key) : []);
            await setReviewStatus(connection, sheetId, allFields, nextStatus);
        }

        // The order items cut from this sheet follow the decision: cleared lets them
        // into production, anything else holds them where they are.
        const itemStatus = decision === 'clear' ? 'cleared' : 'held';
        await connection.execute(
            `UPDATE order_items SET sheet_status = ?
             WHERE id IN (SELECT order_item_id FROM measurement_snapshots WHERE profile_id = ?)`,
            [itemStatus, sheetId]
        );
        res.json({ success: true, id: sheetId, status: nextStatus, items: itemStatus, asked_fields: reviewFields ? JSON.parse(reviewFields) : [] });
    } catch (err) {
        console.error('Review error:', err.message);
        res.status(500).json({ error: 'Could not save the review' });
    } finally {
        if (connection) connection.release();
    }
});

// Admin only: remove a sheet that should not be there, such as a test row or one
// a customer asked to have deleted. The snapshots it produced on orders stay, so a
// garment that was already cut keeps its record.
router.delete('/admin/measurements/:id', requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(400).json({ error: 'Unknown sheet' });
        const [result] = await connection.execute('DELETE FROM measurement_profiles WHERE id = ?', [sheetId]);
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Sheet not found' });
        res.json({ deleted: true, id: sheetId });
    } catch (err) {
        console.error('Delete sheet error:', err.message);
        res.status(500).json({ error: 'Could not delete the sheet' });
    } finally {
        if (connection) connection.release();
    }
});

// Admin only: what the boot check found, so a failed migration is visible
// instead of buried in a log line on a host that keeps no log.
router.get('/admin/measurements/schema', requireAdmin, (req, res) => {
    const report = schemaReport();
    if (!report) return res.status(503).json({ error: 'The schema check has not run yet' });
    res.json(report);
});


// --- the sheet ----------------------------------------------------------
// A sheet is a draft the customer fills, then submits. Submitting is what puts it
// in front of the reviewer; it never blocks the order (the order path only needs
// a submitted sheet, and the cutting table waits for the review).

const MAX_CM = 300;
const FLAG_GAP_CM = 5;

function parseValues(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (err) {
        return {};
    }
}

// Every field is checked against the range the field list publishes, so a 61 cm
// chest is caught here rather than in the review queue.
function checkValues(garment, raw) {
    const values = {};
    const missing = [];
    const outOfRange = [];
    for (const field of garment.fields) {
        const value = raw ? raw[field.key] : undefined;
        if (value === undefined || value === null || value === '') {
            if (field.required) missing.push(field.key);
            continue;
        }
        const number = Number(value);
        if (!Number.isFinite(number) || number <= 0 || number > MAX_CM) {
            outOfRange.push(field.key);
            continue;
        }
        if (number < field.min || number > field.max) {
            outOfRange.push(field.key);
            continue;
        }
        values[field.key] = Math.round(number * 10) / 10;
    }
    return { values, missing, outOfRange };
}

function publicProfile(row) {
    return {
        id: row.id,
        garment_type: row.garment_type,
        method: row.method,
        unit: row.unit,
        values: parseValues(row.values_json),
        estimates: row.ai_json ? (typeof row.ai_json === 'string' ? JSON.parse(row.ai_json) : row.ai_json) : null,
        flags: row.flags_json ? (typeof row.flags_json === 'string' ? JSON.parse(row.flags_json) : row.flags_json) : null,
        fit_preference: row.fit_preference,
        height_cm: row.height_cm,
        status: row.status,
        review_note: row.review_note,
        reviewed_at: row.reviewed_at,
        version: row.version,
        source: row.source || 'customer_entered',
        confirmed_at: row.confirmed_at || null,
        created_at: row.created_at,
        updated_at: row.updated_at
    };
}

// The sheet plus its confidence reading: the shape every customer and admin view
// uses, so the status and the reason can never drift apart.
function sheetWithConfidence(row) {
    const profile = publicProfile(row);
    // The reading is a convenience on top of the sheet. If a stored sheet is in a
    // shape the rules do not expect, the sheet still comes back and the review
    // queue still loads: a missing badge is not worth a failed request.
    try {
        profile.confidence = confidenceForSheet(garmentOrNull(row.garment_type), profile);
    } catch (err) {
        console.error('Confidence reading failed for sheet ' + row.id + ':', err.message);
        profile.confidence = null;
    }
    return profile;
}

// Writes one immutable version row. Called on every save and on submit, so the
// history is the record of what changed, not a reconstruction.
async function recordVersion(connection, sheet, version, values, source, confirmedAt, changedBy) {
    // History is valuable but never worth losing the customer's numbers over: if
    // the version table is missing or unhappy, the save still stands and the
    // failure shows in the log and on the schema report.
    try {
        await connection.execute(
            'INSERT INTO measurement_versions (profile_id, version, values_json, fit_preference, height_cm, source, confirmed_at, changed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [sheet.id, version, JSON.stringify(values || {}), sheet.fit_preference || null, sheet.height_cm || null, source, confirmedAt || null, changedBy]
        );
    } catch (err) {
        console.error('Version history write failed for sheet ' + sheet.id + ':', err.message);
    }
    return version;
}

async function ownSheet(connection, id, userEmail, statuses) {
    const sheetId = parseInt(id, 10);
    if (!Number.isInteger(sheetId)) return { error: 'Unknown sheet', code: 'measure_sheet_not_found' };
    const [rows] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [sheetId]);
    if (rows.length === 0) return { error: 'Sheet not found', code: 'measure_sheet_not_found' };
    const sheet = rows[0];
    if (String(sheet.user_email).toLowerCase() !== String(userEmail || '').toLowerCase()) {
        return { error: 'Sheet not found', code: 'measure_sheet_not_found' };
    }
    if (statuses && !statuses.includes(sheet.status)) {
        return { error: 'This sheet has already been submitted.', code: 'measure_sheet_submitted' };
    }
    return { sheet };
}

// The marks are written beside the numbers, never instead of them: a failure here leaves
// the sheet exactly as it was and shows in the log.
async function recordFieldMarks(connection, profileId, values, source, confirmedAt, by, reviewStatus) {
    const clean = values || {};
    for (const key of Object.keys(clean)) {
        if (clean[key] === null || clean[key] === undefined || clean[key] === '') continue;
        try {
            await connection.execute(
                `INSERT INTO measurement_field_marks (profile_id, field_key, source, confirmed_at, review_status, recorded_by)
                 VALUES (?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE source = VALUES(source), confirmed_at = VALUES(confirmed_at),
                                         review_status = VALUES(review_status), recorded_by = VALUES(recorded_by)`,
                [profileId, String(key).slice(0, 64), String(source || 'unknown'), confirmedAt || null, String(reviewStatus || 'unreviewed'), by || null]
            );
        } catch (err) {
            console.error('Field mark write failed for sheet ' + profileId + ' field ' + key + ': ' + err.message);
        }
    }
}

async function readMarks(connection, profileIds) {
    const ids = (profileIds || []).filter((id) => Number.isInteger(Number(id)));
    if (!ids.length) return {};
    const marks = {};
    try {
        const placeholders = ids.map(() => '?').join(',');
        const [rows] = await connection.execute(
            'SELECT profile_id, field_key, source, confirmed_at, review_status, note, recorded_by, created_at FROM measurement_field_marks WHERE profile_id IN (' + placeholders + ')',
            ids
        );
        for (const row of rows) {
            marks[row.profile_id] = marks[row.profile_id] || [];
            marks[row.profile_id].push(row);
        }
    } catch (err) {
        console.error('Field marks read failed: ' + err.message);
    }
    return marks;
}

async function setReviewStatus(connection, profileId, fieldKeys, status) {
    const keys = (fieldKeys || []).map((key) => String(key));
    if (!keys.length) return;
    try {
        const placeholders = keys.map(() => '?').join(',');
        await connection.execute(
            'UPDATE measurement_field_marks SET review_status = ? WHERE profile_id = ? AND field_key IN (' + placeholders + ')',
            [String(status), profileId].concat(keys)
        );
    } catch (err) {
        console.error('Field review write failed for sheet ' + profileId + ': ' + err.message);
    }
}

async function safeVersions(connection, profileId) {
    try {
        const [rows] = await connection.execute(
            'SELECT version, values_json, source, changed_by, confirmed_at, created_at FROM measurement_versions WHERE profile_id = ? ORDER BY version ASC',
            [profileId]
        );
        return rows;
    } catch (err) { return []; }
}

async function safeFeedback(connection, profileId) {
    try {
        const [rows] = await connection.execute(
            'SELECT order_item_id, profile_version, fit_result, areas_json, length_ok, would_repeat, note, created_at FROM measurement_feedback WHERE profile_id = ? ORDER BY created_at DESC',
            [profileId]
        );
        return rows;
    } catch (err) { return []; }
}

async function fieldsFor(connection, sheet) {
    const marks = await readMarks(connection, [sheet.id]);
    return provenance.fieldView(garmentOrNull(sheet.garment_type), parseValues(sheet.values_json), marks[sheet.id] || []);
}

router.post('/measurements', requireAuth, async (req, res) => {
    let connection;
    try {
        const garment = garmentOrNull(req.body.garment_type);
        if (!garment) return res.status(400).json({ error: 'Unknown garment type', code: 'measure_garment_unknown' });
        const method = String(req.body.method || 'tape');
        if (!METHODS.includes(method)) return res.status(400).json({ error: 'Unknown measuring method', code: 'measure_method_unknown' });
        const fit = req.body.fit_preference ? String(req.body.fit_preference) : 'regular';
        if (!FIT_OPTIONS.includes(fit)) return res.status(400).json({ error: 'Unknown fit preference', code: 'measure_fit_unknown' });
        const height = req.body.height_cm === undefined || req.body.height_cm === null || req.body.height_cm === ''
            ? null : parseInt(req.body.height_cm, 10);
        if (height !== null && (!Number.isInteger(height) || height < 120 || height > 220)) {
            return res.status(400).json({ error: 'Height must be between 120 and 220 cm', code: 'measure_height_range' });
        }

        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'INSERT INTO measurement_profiles (user_email, garment_type, method, unit, values_json, fit_preference, height_cm, status, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)',
            [req.user.email, garment.key, method, UNIT, JSON.stringify({}), fit, height, 'draft']
        );
        // Version 0 means nothing saved yet: the first save is version 1, the
        // number a customer expects to see against their own sheet.
        res.status(201).json({ id: result.insertId, status: 'draft', version: 0 });
    } catch (err) {
        console.error('Create sheet error:', err.message);
        res.status(500).json({ error: 'Could not start the measurement sheet', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

router.put('/measurements/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await ownSheet(connection, req.params.id, req.user.email, ['draft', 're_measure']);
        if (found.error) return res.status(404).json({ error: found.error, code: found.code });
        const sheet = found.sheet;
        const garment = garmentOrNull(sheet.garment_type);
        if (!garment) return res.status(400).json({ error: 'Unknown garment type', code: 'measure_garment_unknown' });

        const checked = checkValues(garment, req.body.values || {});
        const fit = req.body.fit_preference ? String(req.body.fit_preference) : sheet.fit_preference;
        if (!FIT_OPTIONS.includes(fit)) return res.status(400).json({ error: 'Unknown fit preference', code: 'measure_fit_unknown' });
        // Height is optional but kept with the sheet: it is the only cross-check on
        // a set of numbers that arrived from a tape rather than a camera.
        let height = sheet.height_cm;
        if (req.body.height_cm !== undefined) {
            if (req.body.height_cm === null || req.body.height_cm === '') height = null;
            else {
                const parsed = parseInt(req.body.height_cm, 10);
                if (!Number.isInteger(parsed) || parsed < 120 || parsed > 220) {
                    return res.status(400).json({ error: 'Height must be between 120 and 220 cm', code: 'measure_height_range' });
                }
                height = parsed;
            }
        }

        // A customer with no tape can take the photo estimate as their number. It is written
        // only when they name the fields, and it is marked as an estimate so no later view
        // can read it as a measurement.
        const accepted = Array.isArray(req.body.accepted_estimates) ? req.body.accepted_estimates : [];
        const takenEstimates = accepted.length
            ? provenance.acceptedEstimateValues(garment, sheet.ai_json, accepted)
            : { values: {}, keys: [] };
        const acceptedKeys = takenEstimates.keys;
        Object.assign(checked.values, takenEstimates.values);

        const nextVersion = Number(sheet.version || 0) + 1;
        await connection.execute(
            'UPDATE measurement_profiles SET values_json = ?, fit_preference = ?, height_cm = ?, version = ?, source = ?, updated_at = NOW() WHERE id = ?',
            [JSON.stringify(checked.values), fit, height, nextVersion, acceptedKeys.length ? 'mixed_estimate' : versionSource(sheet), sheet.id]
        );
        // The numbers that were just replaced stay readable: an order that was cut
        // from them can still be explained.
        await recordVersion(connection, Object.assign({}, sheet, { fit_preference: fit, height_cm: height }), nextVersion, checked.values, acceptedKeys.length ? 'mixed_estimate' : versionSource(sheet), sheet.confirmed_at, req.user.email);
        // A number that has just been edited cannot keep an earlier review: it goes back to
        // unreviewed so nobody reads a cleared sheet that no longer matches.
        await recordFieldMarks(connection, sheet.id, checked.values, provenance.sourceFromVersionSource(versionSource(sheet)), sheet.confirmed_at, req.user.email, 'unreviewed');
        // The accepted estimates are marked last so they win for their own fields.
        for (const key of acceptedKeys) {
            await recordFieldMarks(connection, sheet.id, { [key]: checked.values[key] }, 'ai_estimated', sheet.confirmed_at, req.user.email, 'unreviewed');
        }
        res.json({
            id: sheet.id,
            status: sheet.status,
            version: nextVersion,
            values: checked.values,
            missing: checked.missing,
            outOfRange: checked.outOfRange
        });
    } catch (err) {
        console.error('Update sheet error:', err.message);
        res.status(500).json({ error: 'Could not save the sheet', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// The estimator is the browser's: pose landmarks and silhouette widths on the
// device, then the numbers land here. This route does the part a device cannot:
// compare them with what the customer entered, decide what to ask, and keep the
// record with its model version.
router.post('/measurements/:id/analyse', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await ownSheet(connection, req.params.id, req.user.email, ['draft', 're_measure']);
        if (found.error) return res.status(404).json({ error: found.error, code: found.code });
        const sheet = found.sheet;
        const garment = garmentOrNull(sheet.garment_type);
        const entered = parseValues(sheet.values_json);
        const rawEstimates = req.body.estimates && typeof req.body.estimates === 'object' ? req.body.estimates : {};
        const model = String(req.body.model || 'unknown').slice(0, 48);

        const dimensions = {};
        const questions = [];
        for (const field of garment.fields) {
            const estimate = Number(rawEstimates[field.key]);
            if (!Number.isFinite(estimate) || estimate <= 0 || estimate > MAX_CM) continue;
            const rounded = Math.round(estimate * 10) / 10;
            const value = entered[field.key];
            const gap = value === undefined ? null : Math.round((rounded - Number(value)) * 10) / 10;
            dimensions[field.key] = { estimate: rounded, entered: value === undefined ? null : Number(value), gap: gap };
            if (gap !== null && Math.abs(gap) > FLAG_GAP_CM) {
                questions.push({ field: field.key, estimate: rounded, entered: Number(value), gap: gap });
            }
        }

        const ai = { model: model, at: new Date().toISOString(), dimensions: dimensions };
        const flags = { questions: questions, gapLimitCm: FLAG_GAP_CM, contested: [] };
        await connection.execute(
            'UPDATE measurement_profiles SET ai_json = ?, flags_json = ?, updated_at = NOW() WHERE id = ?',
            [JSON.stringify(ai), JSON.stringify(flags), sheet.id]
        );

        const confidence = questions.length === 0 && Object.keys(dimensions).length > 0 ? 'high' : (Object.keys(dimensions).length === 0 ? 'none' : 'check');
        res.json({ confidence: confidence, dimensions: dimensions, questions: questions });
    } catch (err) {
        console.error('Analyse error:', err.message);
        res.status(500).json({ error: 'Could not analyse the sheet', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// One answer about one number: a new value, or "I am sure", which keeps the
// customer's number and marks the dimension for a reviewer.
router.post('/measurements/:id/answer', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await ownSheet(connection, req.params.id, req.user.email, ['draft', 're_measure']);
        if (found.error) return res.status(404).json({ error: found.error, code: found.code });
        const sheet = found.sheet;
        const garment = garmentOrNull(sheet.garment_type);
        const field = garment.fields.find((f) => f.key === String(req.body.field || ''));
        if (!field) return res.status(400).json({ error: 'Unknown measurement', code: 'measure_answer_unknown' });

        const values = parseValues(sheet.values_json);
        const flags = sheet.flags_json
            ? (typeof sheet.flags_json === 'string' ? JSON.parse(sheet.flags_json) : sheet.flags_json)
            : { questions: [], contested: [] };
        flags.contested = Array.isArray(flags.contested) ? flags.contested : [];

        if (req.body.confirm === true) {
            if (!flags.contested.includes(field.key)) flags.contested.push(field.key);
        } else {
            const number = Number(req.body.value);
            if (!Number.isFinite(number) || number < field.min || number > field.max) {
                return res.status(400).json({ error: 'That number is outside the range for ' + field.label_en, code: 'measure_value_range', params: { field: field.label_ar || field.label_en, field_en: field.label_en, min: field.min, max: field.max } });
            }
            values[field.key] = Math.round(number * 10) / 10;
            flags.contested = flags.contested.filter((key) => key !== field.key);
        }

        await connection.execute(
            'UPDATE measurement_profiles SET values_json = ?, flags_json = ?, updated_at = NOW() WHERE id = ?',
            [JSON.stringify(values), JSON.stringify(flags), sheet.id]
        );
        // Answering a question makes that one number the customer's own, with today's date.
        await recordFieldMarks(connection, sheet.id, { [field.key]: values[field.key] }, 'customer_entered', new Date(), req.user.email, 'unreviewed');
        res.json({ values: values, contested: flags.contested });
    } catch (err) {
        console.error('Answer error:', err.message);
        res.status(500).json({ error: 'Could not save the answer', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// What the reviewer asked about, and nothing else. A re-measure is a question about
// specific numbers, so this route returns only those: the rest of the sheet is not
// reopened for editing.
router.get('/measurements/:id/recheck', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const [rows] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [sheetId]);
        const sheet = rows[0];
        if (!sheet) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        if (String(sheet.user_email).toLowerCase() !== String(req.user.email).toLowerCase()) {
            return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        }
        if (sheet.status !== 're_measure') {
            return res.status(409).json({ error: 'This sheet is not waiting for a re-measure', code: 'measure_not_waiting_recheck' });
        }
        const garment = garmentOrNull(sheet.garment_type);
        const asked = sheet.review_fields_json ? JSON.parse(sheet.review_fields_json) : [];
        const values = parseValues(sheet.values_json);
        const fields = (garment ? garment.fields : [])
            .filter((field) => asked.includes(field.key))
            .map((field) => ({
                key: field.key,
                label: field.label_en,
                label_ar: field.label_ar,
                current: values[field.key] === undefined ? null : Number(values[field.key]),
                min: field.min,
                max: field.max,
                hint: field.hint_en || null
            }));
        res.json({
            sheet_id: sheetId,
            garment_type: sheet.garment_type,
            note: sheet.review_note || null,
            asked_by: sheet.reviewer_email || null,
            version: sheet.version,
            fields: fields,
            note_to_customer: 'Only these numbers are being asked about. Everything else on your sheet stays as it is.'
        });
    } catch (err) {
        console.error('Recheck read error:', err.message);
        res.status(500).json({ error: 'Could not read the re-measure request', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// The customer's answer lands back on the sheet as a new version, so the reviewer sees
// what changed rather than a sheet that silently looks different.
router.post('/measurements/:id/recheck', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const [rows] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [sheetId]);
        const sheet = rows[0];
        if (!sheet) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        if (String(sheet.user_email).toLowerCase() !== String(req.user.email).toLowerCase()) {
            return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        }
        if (sheet.status !== 're_measure') {
            return res.status(409).json({ error: 'This sheet is not waiting for a re-measure', code: 'measure_not_waiting_recheck' });
        }
        const garment = garmentOrNull(sheet.garment_type);
        const asked = sheet.review_fields_json ? JSON.parse(sheet.review_fields_json) : [];
        const incoming = (req.body && req.body.values) || {};
        const values = parseValues(sheet.values_json);
        const changes = [];
        for (const key of asked) {
            const field = garment.fields.find((f) => f.key === key);
            if (!field) continue;
            const raw = incoming[key];
            if (raw === undefined || raw === null || raw === '') continue;
            const number = Number(raw);
            if (!Number.isFinite(number) || number < field.min || number > field.max) {
                return res.status(400).json({ error: 'That number is outside the range for ' + field.label_en, code: 'measure_value_range', params: { field: field.label_ar || field.label_en, field_en: field.label_en, min: field.min, max: field.max } });
            }
            const before = values[key] === undefined ? null : Number(values[key]);
            const after = Math.round(number * 10) / 10;
            if (before !== after) changes.push({ field: key, label: field.label_en, before: before, after: after });
            values[key] = after;
        }
        if (changes.length === 0) {
            return res.status(400).json({ error: 'No new number arrived for what was asked', code: 'measure_recheck_no_new' });
        }
        const nextVersion = Number(sheet.version || 1) + 1;
        await connection.execute(
            'UPDATE measurement_profiles SET values_json = ?, version = ?, status = ?, review_fields_json = NULL, updated_at = NOW() WHERE id = ?',
            [JSON.stringify(values), nextVersion, 'submitted', sheetId]
        );
        // The version row is written with the same helper every other save uses, so a
        // re-measure lands in history exactly like a first submission.
        await recordVersion(connection, sheet, nextVersion, values, 'recheck', new Date(), req.user.email);
        await recordFieldMarks(connection, sheetId, values, 'recheck', new Date(), req.user.email, 'unreviewed');
        res.json({ sheet_id: sheetId, version: nextVersion, status: 'submitted', changes: changes });
    } catch (err) {
        console.error('Recheck answer error:', err.message);
        res.status(500).json({ error: 'Could not save the re-measured numbers', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// What changed between the last two versions, for the reviewer: the number, what it
// was, and what it is now.
router.get('/admin/measurements/:id/changes', requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(404).json({ error: 'Sheet not found' });
        const [sheets] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [sheetId]);
        if (!sheets[0]) return res.status(404).json({ error: 'Sheet not found' });
        const garment = garmentOrNull(sheets[0].garment_type);
        const [versions] = await connection.execute(
            'SELECT version, values_json, source, created_at FROM measurement_versions WHERE profile_id = ? ORDER BY version DESC LIMIT 2',
            [sheetId]
        );
        if (versions.length < 2) {
            return res.json({ sheet_id: sheetId, changes: [], note: 'Only one version exists, so there is nothing to compare yet.' });
        }
        const after = parseValues(versions[0].values_json);
        const before = parseValues(versions[1].values_json);
        const changes = [];
        for (const field of (garment ? garment.fields : [])) {
            const a = before[field.key] === undefined ? null : Number(before[field.key]);
            const b = after[field.key] === undefined ? null : Number(after[field.key]);
            if (a !== b) changes.push({ field: field.key, label: field.label_en, before: a, after: b, delta: (a !== null && b !== null) ? Math.round((b - a) * 10) / 10 : null });
        }
        res.json({
            sheet_id: sheetId,
            from_version: versions[1].version,
            to_version: versions[0].version,
            source: versions[0].source,
            changes: changes
        });
    } catch (err) {
        console.error('Changes read error:', err.message);
        res.status(500).json({ error: 'Could not compare the versions' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/measurements/:id/submit', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await ownSheet(connection, req.params.id, req.user.email, ['draft', 're_measure']);
        if (found.error) return res.status(404).json({ error: found.error, code: found.code });
        const sheet = found.sheet;
        const garment = garmentOrNull(sheet.garment_type);
        const checked = checkValues(garment, parseValues(sheet.values_json));
        if (checked.missing.length > 0 || checked.outOfRange.length > 0) {
            return res.status(400).json({
                error: 'Some measurements are missing or out of range', code: 'measure_missing_or_out_of_range',
                missing: checked.missing,
                outOfRange: checked.outOfRange
            });
        }
        const nextVersion = Number(sheet.version || 0) + 1;
        const source = versionSource(sheet);
        // A number that came in as a photo estimate keeps that label through the submit.
        const marksBefore = await readMarks(connection, [sheet.id]);
        const estimatedKeys = provenance.keptEstimateKeys(marksBefore[sheet.id] || [], checked.values);
        await connection.execute(
            "UPDATE measurement_profiles SET status = 'submitted', values_json = ?, version = ?, source = ?, confirmed_at = NOW(), updated_at = NOW() WHERE id = ?",
            [JSON.stringify(checked.values), nextVersion, source, sheet.id]
        );
        // confirmed_at is the customer saying these are the numbers; the version row
        // is what makes that statement checkable later.
        await recordVersion(connection, sheet, nextVersion, checked.values, source, new Date(), req.user.email);
        // The moment the customer says these are the numbers is the confirmation date every
        // field carries from here on.
        await recordFieldMarks(connection, sheet.id, checked.values, provenance.sourceFromVersionSource(source), new Date(), req.user.email, 'unreviewed');
        for (const key of estimatedKeys) {
            await recordFieldMarks(connection, sheet.id, { [key]: checked.values[key] }, 'ai_estimated', new Date(), req.user.email, 'unreviewed');
        }
        res.json({ id: sheet.id, status: 'submitted', version: nextVersion, source: source, estimated_fields: estimatedKeys, code: 'sheet_submitted', params: { id: sheet.id } });
    } catch (err) {
        console.error('Submit sheet error:', err.message);
        res.status(500).json({ error: 'Could not submit the sheet', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/measurements/me', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            'SELECT * FROM measurement_profiles WHERE user_email = ? ORDER BY id DESC',
            [req.user.email]
        );
        const latest = {};
        for (const row of rows) {
            if (!latest[row.garment_type]) latest[row.garment_type] = sheetWithConfidence(row);
        }
        res.json({ sheets: Object.values(latest), garments: garmentList(), fitOptions: FIT_OPTIONS, fitLabels: FIT_LABELS });
    } catch (err) {
        console.error('Read sheets error:', err.message);
        res.status(500).json({ error: 'Could not read the sheets', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/measurements/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const [rows] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [sheetId]);
        if (rows.length === 0) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const row = rows[0];
        const isOwner = String(row.user_email).toLowerCase() === String(req.user.email).toLowerCase();
        if (!isOwner && req.user.role !== 'admin') return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const payload = sheetWithConfidence(row);
        // Every number with its source, its confirmation date and its review state.
        payload.fields = await fieldsFor(connection, row);
        res.json(payload);
    } catch (err) {
        console.error('Read sheet error:', err.message);
        res.status(500).json({ error: 'Could not read the sheet', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// Every saved version of a sheet, newest first. The owner, or an admin.
router.get('/measurements/:id/versions', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const [sheets] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [sheetId]);
        if (sheets.length === 0) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const sheet = sheets[0];
        const isOwner = String(sheet.user_email).toLowerCase() === String(req.user.email).toLowerCase();
        if (!isOwner && req.user.role !== 'admin') return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });

        const [rows] = await connection.execute(
            'SELECT version, values_json, fit_preference, height_cm, source, confirmed_at, created_at FROM measurement_versions WHERE profile_id = ? ORDER BY version DESC LIMIT 50',
            [sheetId]
        );
        res.json({
            sheet_id: sheetId,
            garment_type: sheet.garment_type,
            current_version: sheet.version,
            versions: rows.map((row) => ({
                version: row.version,
                values: parseValues(row.values_json),
                fit_preference: row.fit_preference,
                height_cm: row.height_cm,
                source: row.source,
                confirmed_at: row.confirmed_at,
                created_at: row.created_at
            }))
        });
    } catch (err) {
        console.error('Version history error:', err.message);
        res.status(500).json({ error: 'Could not read the version history', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// Post-delivery fit feedback. One answer per order item, tied to the garment and
// to the exact version of the sheet the piece was made from.
router.post('/measurements/feedback', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const itemId = parseInt(req.body.order_item_id, 10);
        if (!Number.isInteger(itemId) || itemId <= 0) {
            return res.status(400).json({ error: 'An order item id is required', code: 'measure_order_item_required' });
        }

        // The item has to be this customer's, and delivered: feedback about a piece
        // nobody has received is not evidence of anything.
        const [items] = await connection.execute(
            `SELECT i.id, i.measurement_profile_id, i.product_name, o.user_email, o.status AS order_status
             FROM order_items i JOIN orders o ON o.id = i.order_id
             WHERE i.id = ?`,
            [itemId]
        );
        if (items.length === 0) return res.status(404).json({ error: 'Order item not found', code: 'measure_order_item_not_found' });
        const item = items[0];
        if (String(item.user_email).toLowerCase() !== String(req.user.email).toLowerCase()) {
            return res.status(404).json({ error: 'Order item not found', code: 'measure_order_item_not_found' });
        }
        if (item.order_status !== 'delivered') {
            return res.status(409).json({ error: 'Feedback opens when the piece is marked delivered.', code: 'measure_feedback_needs_delivery' });
        }
        if (!item.measurement_profile_id) {
            return res.status(409).json({ error: 'This item was not cut from a measurement sheet.', code: 'measure_feedback_not_cut' });
        }

        const [profiles] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [item.measurement_profile_id]);
        if (profiles.length === 0) return res.status(409).json({ error: 'The measurement sheet behind this item is gone.', code: 'measure_feedback_sheet_gone' });
        const profile = profiles[0];
        const garment = garmentOrNull(profile.garment_type);

        const checked = validateFeedback(garment, req.body);
        if (checked.errors.length > 0) {
            return res.status(400).json({ error: checked.errors[0], errors: checked.errors, code: 'request_malformed' });
        }

        const [existing] = await connection.execute('SELECT id FROM measurement_feedback WHERE order_item_id = ?', [itemId]);
        if (existing.length > 0) {
            return res.status(409).json({ error: 'Feedback for this piece is already recorded.', code: 'measure_feedback_already' });
        }

        await connection.execute(
            'INSERT INTO measurement_feedback (profile_id, profile_version, order_item_id, garment_type, user_email, fit_result, areas_json, length_ok, would_repeat, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [profile.id, profile.version, itemId, profile.garment_type, req.user.email, checked.value.fit_result, JSON.stringify(checked.value.areas), checked.value.length_ok, checked.value.would_repeat, checked.value.note]
        );
        res.status(201).json({ success: true, order_item_id: itemId, profile_id: profile.id, profile_version: profile.version });
    } catch (err) {
        console.error('Feedback error:', err.message);
        res.status(500).json({ error: 'Could not save the feedback', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// Feedback already given for a sheet, and the questions still open for delivered
// pieces cut from it. The owner, or an admin.
router.get('/measurements/:id/feedback', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const [sheets] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [sheetId]);
        if (sheets.length === 0) return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });
        const sheet = sheets[0];
        const isOwner = String(sheet.user_email).toLowerCase() === String(req.user.email).toLowerCase();
        if (!isOwner && req.user.role !== 'admin') return res.status(404).json({ error: 'Sheet not found', code: 'measure_sheet_not_found' });

        const [rows] = await connection.execute(
            'SELECT order_item_id, profile_version, fit_result, areas_json, length_ok, would_repeat, note, created_at FROM measurement_feedback WHERE profile_id = ? ORDER BY created_at DESC LIMIT 20',
            [sheetId]
        );
        const [open] = await connection.execute(
            `SELECT i.id AS order_item_id, i.product_name, o.created_at AS ordered_at
             FROM order_items i
             JOIN orders o ON o.id = i.order_id
             LEFT JOIN measurement_feedback f ON f.order_item_id = i.id
             WHERE i.measurement_profile_id = ? AND o.status = 'delivered' AND f.id IS NULL
             ORDER BY o.created_at DESC LIMIT 20`,
            [sheetId]
        );
        res.json({
            sheet_id: sheetId,
            garment_type: sheet.garment_type,
            labels: FEEDBACK_LABELS,
            results: FEEDBACK_RESULTS,
            given: rows.map((row) => ({
                order_item_id: row.order_item_id,
                profile_version: row.profile_version,
                fit_result: row.fit_result,
                areas: row.areas_json ? (typeof row.areas_json === 'string' ? JSON.parse(row.areas_json) : row.areas_json) : [],
                length_ok: row.length_ok === null ? null : Boolean(Number(row.length_ok)),
                would_repeat: row.would_repeat === null ? null : Boolean(Number(row.would_repeat)),
                note: row.note,
                created_at: row.created_at
            })),
            awaiting: open
        });
    } catch (err) {
        console.error('Read feedback error:', err.message);
        res.status(500).json({ error: 'Could not read the feedback', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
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
