// Designer verification routes: the designer's application, and the admin's decision.
//
// Additive only, like the other modules: tables created on boot, a readiness probe,
// and no change to publishing or payment anywhere.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const rules = require('../lib/designer-verification');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS designer_verifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        designer_email VARCHAR(255) NOT NULL,
        state VARCHAR(32) NOT NULL DEFAULT 'not_verified',
        statement TEXT,
        portfolio_link VARCHAR(900) DEFAULT NULL,
        submitted_at DATETIME DEFAULT NULL,
        reviewed_by VARCHAR(255) DEFAULT NULL,
        decided_at DATETIME DEFAULT NULL,
        decision_note VARCHAR(900) DEFAULT NULL,
        verification_date DATETIME DEFAULT NULL,
        rereview_due_at DATETIME DEFAULT NULL,
        identity_state VARCHAR(32) NOT NULL DEFAULT 'not_available',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_designer (designer_email),
        INDEX idx_state (state)
    )`,
    `CREATE TABLE IF NOT EXISTS designer_verification_pieces (
        id INT AUTO_INCREMENT PRIMARY KEY,
        designer_email VARCHAR(255) NOT NULL,
        title VARCHAR(160) NOT NULL,
        note VARCHAR(400) DEFAULT NULL,
        image_url VARCHAR(900) DEFAULT NULL,
        position INT NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_designer (designer_email, position)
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

            console.error('designer-verification: could not create ' + name + ': ' + err.message);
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

router.get('/designer-verification/ready', async (req, res) => {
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
        present: report.present,
        failed: (report.failed || []).map((row) => ({ target: row.target, error: row.error }))
    });
});

async function readRecord(connection, designerEmail) {
    const [rows] = await connection.execute(
        'SELECT * FROM designer_verifications WHERE designer_email = ? LIMIT 1',
        [designerEmail]
    );
    const [pieces] = await connection.execute(
        'SELECT id, title, note, image_url, position FROM designer_verification_pieces WHERE designer_email = ? ORDER BY position ASC, id ASC',
        [designerEmail]
    );
    return { row: rows[0] || null, pieces: pieces };
}

// The designer's own record. A designer who has never applied reads the empty state
// rather than a 404, because "not verified yet" is a state, not an error.
router.get('/designer/verification', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const asked = String(req.query.designer || '').trim();
        const isAdmin = req.user.role === 'admin';
        const designerEmail = asked && isAdmin ? asked : req.user.email;
        if (asked && !isAdmin && asked.toLowerCase() !== String(req.user.email).toLowerCase()) {
            return res.status(403).json({ error: 'That application belongs to somebody else.' });
        }
        connection = await pool.getConnection();
        const record = await readRecord(connection, designerEmail);
        const summary = rules.summary(record.row);
        res.json({
            designer_email: designerEmail,
            state: summary.state,
            label: summary.label,
            badge: summary.badge,
            decision_note: summary.decision_note,
            decided_at: summary.decided_at,
            submitted_at: summary.submitted_at,
            verification_date: summary.verification_date,
            rereview_due_at: summary.rereview_due_at,
            rereview_overdue: summary.rereview_overdue,
            can_apply: summary.can_apply,
            identity: summary.identity,
            statement: record.row ? record.row.statement : null,
            portfolio_link: record.row ? record.row.portfolio_link : null,
            pieces: record.pieces,
            states: rules.STATES.map((s) => ({ value: s, label: rules.label(s) }))
        });
    } catch (err) {
        console.error('Designer verification read error:', err.message);
        res.status(500).json({ error: 'Could not read the verification record' });
    } finally {
        if (connection) connection.release();
    }
});

// Applying, or applying again. The pieces are replaced wholesale, which is what a
// portfolio edit is: the application is one document, not a growing pile.
router.post('/designer/verification/apply', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        if (req.user.role !== 'designer') {
            return res.status(403).json({ error: 'Verification applications are for designers' });
        }
        const application = rules.cleanApplication(req.body || {});
        if (application.errors.length) {
            return res.status(400).json({ error: application.errors[0], errors: application.errors });
        }
        connection = await pool.getConnection();
        const existing = await readRecord(connection, req.user.email);
        if (existing.row && existing.row.state === 'under_review') {
            return res.status(409).json({ error: 'Your application is being reviewed right now. You can add to it once the review is done.' });
        }
        await connection.execute(
            `INSERT INTO designer_verifications (designer_email, state, statement, portfolio_link, submitted_at, decision_note, decided_at)
             VALUES (?, 'application_submitted', ?, ?, NOW(), NULL, NULL)
             ON DUPLICATE KEY UPDATE state = 'application_submitted', statement = VALUES(statement),
                portfolio_link = VALUES(portfolio_link), submitted_at = NOW(), decision_note = NULL, decided_at = NULL`,
            [req.user.email, application.statement, application.link]
        );
        await connection.execute('DELETE FROM designer_verification_pieces WHERE designer_email = ?', [req.user.email]);
        let position = 0;
        for (const piece of application.pieces) {
            await connection.execute(
                'INSERT INTO designer_verification_pieces (designer_email, title, note, image_url, position) VALUES (?, ?, ?, ?, ?)',
                [req.user.email, piece.title, piece.note, piece.image_url, position]
            );
            position += 1;
        }
        const record = await readRecord(connection, req.user.email);
        const summary = rules.summary(record.row);
        res.status(201).json({ success: true, state: summary.state, label: summary.label, submitted_at: summary.submitted_at });
    } catch (err) {
        console.error('Designer verification apply error:', err.message);
        res.status(500).json({ error: 'Could not save the application' });
    } finally {
        if (connection) connection.release();
    }
});

// The admin's queue: everyone with a record, the newest applications first.
router.get('/admin/designer-verifications', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT v.*, u.username, u.photo
             FROM designer_verifications v
             LEFT JOIN users u ON u.email = v.designer_email
             ORDER BY FIELD(v.state, 'application_submitted', 'under_review', 'professionally_reviewed', 'verified_designer', 'not_verified'), v.submitted_at DESC, v.id DESC`
        );
        const [pieceRows] = await connection.execute(
            'SELECT designer_email, COUNT(*) AS n FROM designer_verification_pieces GROUP BY designer_email'
        );
        const counts = {};
        for (const row of pieceRows) counts[row.designer_email] = Number(row.n);
        res.json({
            applications: rows.map((row) => {
                const summary = rules.summary(row);
                return {
                    designer_email: row.designer_email,
                    name: row.username || null,
                    photo: row.photo || null,
                    state: summary.state,
                    label: summary.label,
                    submitted_at: summary.submitted_at,
                    decided_at: summary.decided_at,
                    decision_note: summary.decision_note,
                    verification_date: summary.verification_date,
                    rereview_due_at: summary.rereview_due_at,
                    rereview_overdue: summary.rereview_overdue,
                    pieces: counts[row.designer_email] || 0,
                    statement: row.statement,
                    portfolio_link: row.portfolio_link,
                    identity: summary.identity
                };
            }),
            states: rules.STATES.map((s) => ({ value: s, label: rules.label(s) }))
        });
    } catch (err) {
        console.error('Admin verification list error:', err.message);
        res.status(500).json({ error: 'Could not read the applications' });
    } finally {
        if (connection) connection.release();
    }
});

// The decision. A rejection carries a reason the designer reads; a verification
// carries the day it happened and the day it should be looked at again.
router.put('/admin/designer-verifications/:email', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const designerEmail = String(req.params.email || '').trim();
        const state = String((req.body && req.body.state) || '');
        const note = req.body && req.body.note ? String(req.body.note).trim().slice(0, 900) : null;
        if (!designerEmail) return res.status(400).json({ error: 'A designer email is required' });
        if (!rules.isState(state)) return res.status(400).json({ error: 'Unknown verification state' });
        if (rules.needsNote(state) && (!note || note.length < 10)) {
            return res.status(400).json({ error: state === 'not_verified'
                ? 'A rejection needs a reason the designer can read.'
                : 'Say what you reviewed: a verification without a note is a guess.' });
        }
        const days = req.body && req.body.rereview_days ? Number(req.body.rereview_days) : rules.DEFAULT_REREVIEW_DAYS;
        connection = await pool.getConnection();
        const [existing] = await connection.execute('SELECT * FROM designer_verifications WHERE designer_email = ?', [designerEmail]);
        if (existing.length === 0) return res.status(404).json({ error: 'No application from that designer' });

        // The two dates belong to a verification that is standing. Moving the record
        // off "verified designer" clears them, so a lapsed badge cannot keep an old
        // date looking current.
        const verified = state === 'verified_designer';
        await connection.execute(
            `UPDATE designer_verifications
             SET state = ?, reviewed_by = ?, decided_at = NOW(), decision_note = ?,
                 verification_date = ${verified ? 'NOW()' : 'NULL'},
                 rereview_due_at = ${verified ? '?' : 'NULL'}
             WHERE designer_email = ?`,
            verified
                ? [state, req.user.email, note, rules.rereviewDate(new Date(), days), designerEmail]
                : [state, req.user.email, note, designerEmail]
        );
        const record = await readRecord(connection, designerEmail);
        const summary = rules.summary(record.row);
        res.json({ success: true, state: summary.state, label: summary.label, verification_date: summary.verification_date, rereview_due_at: summary.rereview_due_at });
    } catch (err) {
        console.error('Admin verification decision error:', err.message);
        res.status(500).json({ error: 'Could not save the decision' });
    } finally {
        if (connection) connection.release();
    }
});

// Removing an application outright. The admin's queue should hold real designers and
// nothing else, so a record created by mistake, or by a test account, can go.
router.delete('/admin/designer-verifications/:email', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const designerEmail = String(req.params.email || '').trim();
        if (!designerEmail) return res.status(400).json({ error: 'A designer email is required' });
        connection = await pool.getConnection();
        const [pieces] = await connection.execute('DELETE FROM designer_verification_pieces WHERE designer_email = ?', [designerEmail]);
        const [record] = await connection.execute('DELETE FROM designer_verifications WHERE designer_email = ?', [designerEmail]);
        if (!record.affectedRows && !pieces.affectedRows) {
            return res.status(404).json({ error: 'No application from that designer' });
        }
        res.json({ success: true, pieces_removed: pieces.affectedRows || 0, applications_removed: record.affectedRows || 0 });
    } catch (err) {
        console.error('Admin verification delete error:', err.message);
        res.status(500).json({ error: 'Could not delete the application' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, ensureSchemaOnce, schemaReport };
