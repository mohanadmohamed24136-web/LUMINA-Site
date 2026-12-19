// The clock.
//
// One route, one secret, and whatever is due. A serverless host has no scheduler of its
// own, so the scheduler is whoever can reach this route with the secret: Vercel's cron
// (which sends it as a bearer token) or any other timer.
//
// It answers 503 when no secret is configured, 401 when the secret is wrong, and only
// then runs the jobs. It never reports a job as done when it did not run: each result
// comes from the jobs module, which records the outcome in the jobs table.
const express = require('express');
const router = express.Router();
const jobs = require('../lib/jobs');
const eventLog = require('../lib/event-log');
const cronAuth = require('../lib/cron-auth');
const { requireAuth, requireAdmin } = require('../middleware/auth');
require('../lib/jobs-registry');

async function run(req, res) {
    const expected = process.env.CRON_SECRET;
    if (!expected) {
        return res.status(503).json({ error: 'cron is not configured', detail: 'CRON_SECRET is not set on this deployment' });
    }
    if (!cronAuth.matches(cronAuth.presented(req), expected)) {
        return res.status(401).json({ error: 'not allowed' });
    }
    try {
        const started = Date.now();
        const result = await jobs.runDue();
        const took = Date.now() - started;
        await eventLog.record('cron.run', {
            actor: 'cron',
            data: { due: result.due, results: result.results, took_ms: took }
        });
        return res.json({ ok: true, took_ms: took, due: result.due, results: result.results });
    } catch (err) {
        return res.status(500).json({ error: 'the run failed', detail: String((err && err.message) || err) });
    }
}

router.get('/cron/run', run);
router.post('/cron/run', run);

// What the jobs table says, for the console. Counts and timestamps only.
router.get('/cron/status', requireAuth, requireAdmin, async (req, res) => {
    try {
        const rows = await jobs.status();
        const recentEvents = await eventLog.recent(10);
        res.json({ jobs: rows, configured: Boolean(process.env.CRON_SECRET), recent: recentEvents });
    } catch (err) {
        res.status(500).json({ error: 'could not read the jobs table', detail: String((err && err.message) || err) });
    }
});

module.exports = { router: router, run: run };
