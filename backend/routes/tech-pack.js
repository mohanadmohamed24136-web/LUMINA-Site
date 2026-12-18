// The reading path, behind a flag that is off.
//
// When it is off the route answers 503 and touches nothing. When it is on, a reading
// is stored as unconfirmed, a refused reading is stored as refused with its reason,
// and nothing here can mark a value as confirmed: that takes a person.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const reading = require('../lib/tech-pack');
const rateLimit = require('../lib/rate-limit');

// Reading a document calls a model on a metered account, so it is limited per
// account and per address. The count is in the database: a restart does not hand
// the allowance back.
const readLimit = rateLimit.limiter({
    name: 'tech-pack-read', limit: 20, windowSeconds: 3600,
    keys: (req) => ['user:' + (req.user && req.user.id ? req.user.id : 'anon'), 'ip:' + rateLimit.clientIp(req)],
    message: 'Too many documents read in the last hour. Try again later.'
});

let schemaPromise = null;

const TABLE = `CREATE TABLE IF NOT EXISTS tech_pack_reads (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_email VARCHAR(255) NOT NULL,
    source_name VARCHAR(160) DEFAULT NULL,
    model VARCHAR(80) DEFAULT NULL,
    status VARCHAR(16) NOT NULL,
    reason VARCHAR(60) DEFAULT NULL,
    rows_read INT NOT NULL DEFAULT 0,
    measurements JSON DEFAULT NULL,
    refused JSON DEFAULT NULL,
    saw_image TINYINT(1) NOT NULL DEFAULT 0,
    prompt_tokens INT DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    confirmed_by VARCHAR(255) DEFAULT NULL,
    confirmed_at DATETIME DEFAULT NULL,
    INDEX idx_user_day (user_email, created_at)
)`;

function ensureTable() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            const connection = await pool.getConnection();
            try {
                await connection.execute(TABLE);
            } finally {
                connection.release();
            }
        })().catch((err) => { schemaPromise = null; throw err; });
    }
    return schemaPromise;
}

router.get('/tech-pack/status', (req, res) => {
    res.json({
        enabled: reading.readingEnabled(process.env),
        model: reading.modelFor(process.env),
        requires: ['image', 'document_text']
    });
});

router.post('/tech-pack/read', requireAuth, readLimit, async (req, res) => {
    // Off means off: no credentials read, no table touched, no model called.
    if (!reading.readingEnabled(process.env)) {
        return res.status(503).json({ error: 'Reading design documents is not switched on.', code: 'reading_disabled' });
    }
    const input = reading.validateRequest(req.body || {});
    if (input.errors.length) {
        return res.status(400).json({ error: input.errors[0], errors: input.errors, code: 'invalid_request' });
    }
    let connection;
    try {
        await ensureTable();
        const request = reading.buildRequest(input, process.env);
        let payload = null;
        let transportError = null;
        try {
            const response = await fetch(request.url, { method: request.method, headers: request.headers, body: request.body });
            payload = await response.json().catch(function () { return null; });
            if (!response.ok && !(payload && payload.result)) {
                transportError = 'The reading model answered ' + response.status + '.';
            }
        } catch (err) {
            transportError = 'The reading model could not be reached.';
        }

        const result = transportError
            ? { accepted: false, reason: 'model-unreachable', rows: [], refused: [] }
            : reading.assess(payload, input);

        connection = await pool.getConnection();
        const [created] = await connection.execute(
            `INSERT INTO tech_pack_reads (user_email, source_name, model, status, reason, rows_read, measurements, refused, saw_image, prompt_tokens)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user.email,
                String((req.body && req.body.source_name) || '').slice(0, 160) || null,
                request.model,
                result.accepted ? 'unconfirmed' : 'refused',
                result.reason,
                result.rows.length,
                result.rows.length ? JSON.stringify(result.rows) : null,
                result.refused.length ? JSON.stringify(result.refused) : null,
                reading.sawImage(payload) ? 1 : 0,
                reading.promptTokens(payload)
            ]
        );

        if (!result.accepted) {
            return res.status(422).json({
                error: 'This document was not read. ' + refusalSentence(result.reason),
                code: 'unread',
                reason: result.reason,
                refused: result.refused,
                reading_id: created.insertId
            });
        }
        return res.status(201).json({
            reading: {
                id: created.insertId,
                status: 'unconfirmed',
                model: request.model,
                rows: result.rows,
                rows_read: result.rows.length,
                note: 'Read and checked against the document text. Nobody has confirmed these values yet.'
            }
        });
    } catch (err) {
        console.error('Tech pack read error:', err.message);
        return res.status(500).json({ error: 'The document could not be read.', code: 'read_failed' });
    } finally {
        if (connection) connection.release();
    }
});

function refusalSentence(reason) {
    switch (reason) {
        case 'model-returned-nothing': return 'The model answered nothing.';
        case 'model-did-not-see-image': return 'The model answered without the image, so its answer is not about this document.';
        case 'model-refused': return 'The model said it could not see the document.';
        case 'nothing-parsed': return 'No values could be read from the answer.';
        case 'not-in-document': return 'At least one value is not printed on the document, so the reading is refused rather than partly kept.';
        case 'model-unreachable': return 'The reading model could not be reached.';
        default: return 'The answer did not pass the check.';
    }
}

module.exports = router;
module.exports.refusalSentence = refusalSentence;
