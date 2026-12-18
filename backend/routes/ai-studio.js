// The AI studio's server side: one provider, a limit per account, a cost per image,
// a history the customer keeps, and a status that is real.
//
// The browser never sees a key and never chooses a provider. It sends a prompt and a
// request key; the key is what makes a second press the same request instead of a
// second image.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const cloudinary = require('cloudinary').v2;
const rules = require('../lib/image-provider');
const quality = require('../lib/image-quality');
const { codeOf } = require('../lib/http-errors');
const rateLimit = require('../lib/rate-limit');

// A burst guard on top of the daily allowance the studio already keeps in the
// database: thirty requests an hour for one account, and the same for one address,
// so a loop cannot spend the day's allowance in a minute. Counted in the database,
// so a restart does not reset it.
const generateLimit = rateLimit.limiter({
    name: 'ai-generate', limit: 30, windowSeconds: 3600,
    keys: (req) => ['user:' + (req.user && req.user.id ? req.user.id : 'anon'), 'ip:' + rateLimit.clientIp(req)],
    message: 'Too many image requests in the last hour. Try again later.'
});

const FALLBACK_PREFIX = 'High detail was unavailable';

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS ai_generations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_email VARCHAR(255) NOT NULL,
        request_key VARCHAR(80) NOT NULL,
        prompt TEXT,
        provider VARCHAR(40) NOT NULL,
        model VARCHAR(80) DEFAULT NULL,
        width INT DEFAULT NULL,
        height INT DEFAULT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'pending',
        image_url VARCHAR(1000) DEFAULT NULL,
        error VARCHAR(500) DEFAULT NULL,
        cost_egp DECIMAL(10,4) NOT NULL DEFAULT 0,
        cost_note VARCHAR(160) DEFAULT NULL,
        saved TINYINT(1) NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        finished_at DATETIME DEFAULT NULL,
        UNIQUE KEY uniq_request (user_email, request_key),
        INDEX idx_user_day (user_email, created_at)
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

            console.error('ai-studio: could not create ' + name + ': ' + err.message);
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

router.get('/ai-studio/ready', async (req, res) => {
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
        provider: rules.providerName(process.env),
        provider_configured: typeof rules.provider(process.env).configured === 'function'
            ? rules.provider(process.env).configured(process.env)
            : !rules.provider(process.env).needsKey,
        daily_limit: rules.dailyLimit(process.env),
        cost_per_image_egp: rules.costPerImage(process.env),
        failed: (report.failed || []).map((row) => ({ target: row.target, error: row.error }))
    });
});

function recordView(row) {
    return {
        id: row.id,
        prompt: row.prompt,
        provider: row.provider,
        model: row.model,
        width: row.width,
        height: row.height,
        status: row.status,
        image_url: row.image_url,
        error: row.error,
        cost_egp: Number(row.cost_egp) || 0,
        cost_note: row.cost_note,
        saved: Number(row.saved) === 1,
        fallback: String(row.cost_note || '').indexOf(FALLBACK_PREFIX) === 0
            ? { from: quality.MODELS.high, to: quality.MODELS.standard, note: row.cost_note }
            : null,
        created_at: row.created_at,
        finished_at: row.finished_at
    };
}

async function usageFor(connection, email) {
    const [[row]] = await connection.execute(
        `SELECT COUNT(*) AS used, IFNULL(SUM(cost_egp), 0) AS spent FROM ai_generations
         WHERE user_email = ? AND created_at >= CURDATE()`,
        [email]
    );
    const limit = rules.dailyLimit(process.env);
    return {
        limit: limit,
        used_today: Number(row.used) || 0,
        remaining: Math.max(limit - (Number(row.used) || 0), 0),
        cost_today_egp: Math.round((Number(row.spent) || 0) * 100) / 100,
        cost_per_image_egp: rules.costPerImage(process.env)
    };
}

router.get('/ai/usage', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        res.json(await usageFor(connection, req.user.email));
    } catch (err) {
        console.error('AI usage error:', err.message);
        res.status(500).json({ error: 'Could not read the usage' });
    } finally {
        if (connection) connection.release();
    }
});

// The history, newest first. Saved ones first when asked, so comparing is easy.
router.get('/ai/generations', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const onlySaved = String(req.query.saved || '') === '1';
        const [rows] = await connection.execute(
            `SELECT * FROM ai_generations WHERE user_email = ? ${onlySaved ? 'AND saved = 1' : ''}
             ORDER BY saved DESC, id DESC LIMIT 60`,
            [req.user.email]
        );
        res.json({ generations: rows.map(recordView), usage: await usageFor(connection, req.user.email) });
    } catch (err) {
        console.error('AI history error:', err.message);
        res.status(500).json({ error: 'Could not read the history' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/ai/generations/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A generation id is required' });
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT * FROM ai_generations WHERE id = ? AND user_email = ?', [id, req.user.email]);
        if (rows.length === 0) return res.status(404).json({ error: 'Generation not found' });
        res.json(recordView(rows[0]));
    } catch (err) {
        console.error('AI generation read error:', err.message);
        res.status(500).json({ error: 'Could not read the generation' });
    } finally {
        if (connection) connection.release();
    }
});

// Ask for an image. The row exists before the work starts, so the status is real:
// pending while the provider works, ready with a stored image, failed with a reason.
router.post('/ai/generations', requireAuth, generateLimit, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const input = rules.validate(req.body || {});
        if (input.errors.length) return res.status(400).json({ error: input.errors[0], errors: input.errors });

        connection = await pool.getConnection();
        // A second press with the same key is the same request, not a second image.
        const [existing] = await connection.execute(
            'SELECT * FROM ai_generations WHERE user_email = ? AND request_key = ?',
            [req.user.email, input.requestKey]
        );
        if (existing.length > 0) {
            return res.status(200).json({ duplicate: true, generation: recordView(existing[0]) });
        }

        const usage = await usageFor(connection, req.user.email);
        if (usage.used_today >= usage.limit) {
            return res.status(429).json({ error: rules.limitMessage(usage.limit), usage: usage });
        }

        const chosen = rules.providerName(process.env);
        const cost = rules.costPerImage(process.env);
        const seed = Math.floor(Date.now() / 1000);
        const provider = rules.provider(process.env);
        const requestedQuality = quality.normaliseQuality(req.body && req.body.quality, process.env);
        const requestedModel = quality.modelFor(requestedQuality);
        const [created] = await connection.execute(
            `INSERT INTO ai_generations (user_email, request_key, prompt, provider, model, width, height, status, cost_egp, cost_note)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
            [req.user.email, input.requestKey, input.prompt, chosen, requestedModel,
                input.width, input.height, cost,
                cost > 0 ? 'Billed per image by the provider' : 'The provider charges nothing per image']
        );
        const generationId = created.insertId;

        // One attempt, whatever the model: same shape of answer, same parsing.
        async function runOnce(request) {
            const response = await fetch(request.url, { method: request.method || 'GET', headers: request.headers || {}, body: request.body || undefined });
            const type = response.headers.get('content-type') || 'image/jpeg';
            let payload = null;
            let buffer = null;
            if (/json/.test(type)) {
                payload = await response.json().catch(function () { return null; });
                if (response.ok && payload) {
                    const parsed = provider.parse(payload);
                    buffer = Buffer.from(parsed.base64, 'base64');
                }
            } else if (/^image\//.test(type)) {
                buffer = Buffer.from(await response.arrayBuffer());
            } else {
                const body = await response.text().catch(function () { return ''; });
                payload = body ? { raw: body.slice(0, 200) } : null;
            }
            return { ok: response.ok && !!buffer && buffer.length >= 1000, status: response.status, payload: payload, buffer: buffer };
        }

        try {
            let outcome = null;
            let usedModel = requestedModel;
            let fallbackNote = null;
            if (chosen === 'cloudflare') {
                const first = quality.buildRequest(requestedQuality, { prompt: input.prompt, width: input.width, height: input.height }, process.env);
                outcome = await runOnce(first);
                const plan = quality.planFallback(requestedQuality, outcome);
                if (plan.fellBack) {
                    // The better model ran out or broke. The customer gets the standard
                    // image, and the answer says so instead of pretending.
                    const second = quality.buildRequest('standard', { prompt: input.prompt, width: input.width, height: input.height }, process.env);
                    const secondOutcome = await runOnce(second);
                    if (!secondOutcome.ok) throw new Error('The image provider answered ' + secondOutcome.status + ' on the fallback model');
                    outcome = secondOutcome;
                    usedModel = second.model;
                    fallbackNote = plan.note;
                } else {
                    usedModel = first.model;
                }
                if (!outcome.ok) throw new Error('The image provider answered ' + outcome.status);
            } else {
                const request = provider.buildRequest({ prompt: input.prompt, width: input.width, height: input.height, seed: seed }, process.env);
                outcome = await runOnce(request);
                if (!outcome.ok) throw new Error('The image provider answered ' + outcome.status);
                usedModel = provider.model || null;
            }
            const buffer = outcome.buffer;
            const uploaded = await new Promise((resolve, reject) => {
                const stream = cloudinary.uploader.upload_stream({ folder: 'lumina_ai', resource_type: 'image' }, (err, result) => {
                    if (err) return reject(err);
                    resolve(result);
                });
                stream.end(buffer);
            });
            await connection.execute(
                'UPDATE ai_generations SET status = ?, image_url = ?, model = ?, cost_note = ?, finished_at = NOW() WHERE id = ?',
                ['ready', uploaded.secure_url, usedModel,
                    fallbackNote || (cost > 0 ? 'Billed per image by the provider' : 'The provider charges nothing per image'),
                    generationId]
            );
        } catch (err) {
            console.error('AI generation failed:', err.message);
            await connection.execute(
                'UPDATE ai_generations SET status = ?, error = ?, finished_at = NOW() WHERE id = ?',
                ['failed', String(err.message || 'Generation failed').slice(0, 500), generationId]
            );
        }

        const [rows] = await connection.execute('SELECT * FROM ai_generations WHERE id = ?', [generationId]);
        res.status(201).json({ generation: recordView(rows[0]), usage: await usageFor(connection, req.user.email) });
    } catch (err) {
        console.error('AI generate error:', err.message);
        res.status(500).json({ error: 'Could not generate the image' });
    } finally {
        if (connection) connection.release();
    }
});

// Keeping one, so a customer can come back to it and put two side by side.
router.post('/ai/generations/:id/save', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A generation id is required' });
        const saved = req.body && (req.body.saved === false || Number(req.body.saved) === 0) ? 0 : 1;
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'UPDATE ai_generations SET saved = ? WHERE id = ? AND user_email = ?',
            [saved, id, req.user.email]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Generation not found' });
        const [rows] = await connection.execute('SELECT * FROM ai_generations WHERE id = ?', [id]);
        res.json({ success: true, generation: recordView(rows[0]) });
    } catch (err) {
        console.error('AI save error:', err.message);
        res.status(500).json({ error: 'Could not save the generation' });
    } finally {
        if (connection) connection.release();
    }
});

// Removing one of your own generations, so a failed attempt does not sit in the
// history for ever.
router.delete('/ai/generations/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A generation id is required' });
        connection = await pool.getConnection();
        const [result] = await connection.execute('DELETE FROM ai_generations WHERE id = ? AND user_email = ?', [id, req.user.email]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Generation not found' });
        res.json({ success: true, removed: result.affectedRows });
    } catch (err) {
        console.error('AI delete error:', err.message);
        res.status(500).json({ error: 'Could not remove the generation' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, ensureSchemaOnce, schemaReport };
