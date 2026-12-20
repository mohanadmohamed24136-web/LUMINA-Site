// Fit intelligence for the console and the customer.
//
// The history is the measurement versions that already exist. The flags are arithmetic
// against stated thresholds. The problems name a rule that was broken. The re-measure
// suggestion fills the same request the recheck loop reads, and the admin still presses
// the button. No confidence percentage is produced anywhere, on purpose.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const intel = require('../lib/fit-intel');
const provenance = require('../lib/field-provenance');

function build(profile, versions, feedback) {
    const garment = intel.garmentOrNull(profile.garment_type);
    const history = intel.historyByField(garment, versions);
    const flags = intel.flagUnusualChanges(history);
    const consistency = intel.checkConsistency(garment, profile.values_json, profile.height_cm);
    const suggestion = intel.remeasureSuggestion(flags, consistency);
    const comparison = intel.compareWithFeedback(garment, versions, feedback);
    return {
        sheet: {
            id: profile.id,
            user_email: profile.user_email,
            garment_type: profile.garment_type,
            garment_label: garment ? garment.label_en : null,
            version: Number(profile.version || 1),
            status: profile.status,
            height_cm: profile.height_cm === null || profile.height_cm === undefined ? null : Number(profile.height_cm),
            fit_preference: profile.fit_preference || null,
            updated_at: profile.updated_at || null
        },
        history: {
            version_count: history.version_count,
            fields: history.fields.map((field) => ({
                key: field.key,
                label: field.label,
                kind: field.kind,
                latest: field.latest,
                total_change: field.total_change,
                points: field.points,
                changes: field.changes
            })),
            extra_fields: history.extra_fields,
            note: history.version_count > 1
                ? 'History is every version on this sheet, oldest first.'
                : 'This sheet has one version only, so there is no history to compare yet and nothing is called unusual.'
        },
        flags: flags,
        problems: consistency.problems,
        remeasure: suggestion,
        feedback: comparison
    };
}

async function loadSheet(connection, sheetId) {
    const [rows] = await connection.execute('SELECT * FROM measurement_profiles WHERE id = ?', [sheetId]);
    return rows[0] || null;
}

async function loadVersions(connection, profileId) {
    const [rows] = await connection.execute(
        'SELECT version, values_json, source, changed_by, confirmed_at, created_at FROM measurement_versions WHERE profile_id = ? ORDER BY version ASC',
        [profileId]
    );
    return rows;
}

async function loadFeedback(connection, profileId) {
    const [rows] = await connection.execute(
        'SELECT order_item_id, profile_version, fit_result, areas_json, length_ok, would_repeat, note, created_at FROM measurement_feedback WHERE profile_id = ? ORDER BY created_at DESC',
        [profileId]
    );
    return rows;
}

router.get('/admin/fit-intel/sheet/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(400).json({ error: 'Unknown sheet' });
        const profile = await loadSheet(connection, sheetId);
        if (!profile) return res.status(404).json({ error: 'Sheet not found' });
        const versions = await loadVersions(connection, profile.id);
        const feedback = await loadFeedback(connection, profile.id);
        const result = build(profile, versions, feedback);
        // Each number with its source and its confirmation date, for the same reason the
        // customer sees them: nobody should have to guess whether a number was measured.
        let marks = [];
        try {
            const [rows] = await connection.execute(
                'SELECT profile_id, field_key, source, confirmed_at, review_status, note FROM measurement_field_marks WHERE profile_id = ?',
                [profile.id]
            );
            marks = rows;
        } catch (err) { marks = []; }
        result.fields = provenance.fieldView(intel.garmentOrNull(profile.garment_type), profile.values_json, marks);
        result.caveat = 'The re-measure above is a suggestion with its reasons attached. It is not sent from here: the review action is the admin call.';
        res.json(result);
    } catch (err) {
        console.error('Fit intel sheet error:', err.message);
        res.status(500).json({ error: 'Could not read the fit history' });
    } finally {
        if (connection) connection.release();
    }
});

// One customer, every sheet, grouped by garment: the history they carry between pieces.
router.get('/admin/fit-intel/customer/:email', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const email = String(req.params.email || '').toLowerCase();
        if (!email) return res.status(400).json({ error: 'Which customer?' });
        const [profiles] = await connection.execute(
            'SELECT * FROM measurement_profiles WHERE LOWER(user_email) = ? ORDER BY created_at ASC',
            [email]
        );
        const sheets = [];
        for (const profile of profiles) {
            const versions = await loadVersions(connection, profile.id);
            const feedback = await loadFeedback(connection, profile.id);
            sheets.push(build(profile, versions, feedback));
        }
        const byGarment = {};
        for (const sheet of sheets) {
            const key = sheet.sheet.garment_type || 'unknown';
            byGarment[key] = byGarment[key] || { garment_type: key, sheets: [], flagged: 0, problems: 0 };
            byGarment[key].sheets.push({
                id: sheet.sheet.id,
                version: sheet.sheet.version,
                status: sheet.sheet.status,
                versions_recorded: sheet.history.version_count,
                flagged_changes: sheet.flags.length,
                problems: sheet.problems.length,
                remeasure_needed: sheet.remeasure.needed,
                latest: sheet.history.fields.map((f) => ({ key: f.key, label: f.label, value: f.latest }))
            });
            byGarment[key].flagged += sheet.flags.length;
            byGarment[key].problems += sheet.problems.length;
        }
        res.json({
            user_email: email,
            sheet_count: sheets.length,
            garments: Object.keys(byGarment).map((k) => byGarment[k]),
            sheets: sheets,
            note: sheets.length
                ? 'Each sheet is judged on its own versions. A customer with one sheet per garment has no cross-garment history yet, and nothing here pretends otherwise.'
                : 'This customer has no measurement sheet on record.'
        });
    } catch (err) {
        console.error('Fit intel customer error:', err.message);
        res.status(500).json({ error: 'Could not read the customer history' });
    } finally {
        if (connection) connection.release();
    }
});

// The customer's own view of their own sheet: the same facts, without the console notes.
router.get('/fit-intel/sheet/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const sheetId = parseInt(req.params.id, 10);
        if (!Number.isInteger(sheetId)) return res.status(404).json({ error: 'Sheet not found' });
        const profile = await loadSheet(connection, sheetId);
        if (!profile) return res.status(404).json({ error: 'Sheet not found' });
        const email = String(req.user.email || '').toLowerCase();
        if (String(profile.user_email || '').toLowerCase() !== email && req.user.role !== 'admin') {
            return res.status(404).json({ error: 'Sheet not found' });
        }
        const versions = await loadVersions(connection, profile.id);
        const feedback = await loadFeedback(connection, profile.id);
        const result = build(profile, versions, feedback);
        // Every number with where it came from: the customer's own view must be able to tell
        // an estimate from a measurement.
        let marks = [];
        try {
            const [rows] = await connection.execute(
                'SELECT profile_id, field_key, source, confirmed_at, review_status, note FROM measurement_field_marks WHERE profile_id = ?',
                [profile.id]
            );
            marks = rows;
        } catch (err) { marks = []; }
        res.json({
            sheet: result.sheet,
            history: result.history,
            problems: result.problems,
            feedback: result.feedback,
            fields: provenance.fieldView(intel.garmentOrNull(profile.garment_type), profile.values_json, marks),
            // The sentence and its code travel together: a page that speaks Arabic says the
            // same thing from the code rather than printing an English sentence at a customer.
            next_code: result.problems.some((p) => p.kind === 'empty_sheet')
                ? 'sheet_empty'
                : (result.remeasure.needed ? 'sheet_needs_look' : 'sheet_clear'),
            next: result.problems.some((p) => p.kind === 'empty_sheet')
                ? 'This sheet has no numbers on it yet. It needs filling in before anything can be checked.'
                : (result.remeasure.needed
                    ? 'Some numbers here need another look. The studio decides whether to ask you for a re-measure.'
                    : 'Nothing on this sheet needs another look.')
        });
    } catch (err) {
        console.error('Fit intel own sheet error:', err.message);
        res.status(500).json({ error: 'Could not read the fit history' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, build };
