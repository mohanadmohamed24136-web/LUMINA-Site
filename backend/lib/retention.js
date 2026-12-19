// The retention we state in the privacy policy, as code that actually runs.
//
// The policy used to promise nothing about body measurements or uploaded images,
// and nothing removed them: a closed account left its sheets behind for good. The
// rule now is that every period the policy states has a step here that enforces
// it, and the admin route reports what the last run did.
//
// The run is due once a day. There is no cron on this host, so it is triggered by
// the first request after midnight, awaited before that request is handled. The
// claim is a row keyed by the date, so several instances waking at once still run
// it once. Work is batched, so a backlog never turns one request into a long one.

const pool = require('../config/db');
const rateLimit = require('./rate-limit');
const media = require('./media-cleanup');

// Stated in LUMINA/privacy.html. Changing a number here means changing the text.
const RULES = {
    // A closed account's measurement sheets, their version history, field marks
    // and feedback go within this many days. The numbers a delivered piece was cut
    // from stay on that order, without the sheet.
    orphanMeasurementDays: 30,
    // Anything queued in measurement_media for deletion goes on its date.
    mediaGraceDays: 0,
    // Rate-limit counters are deleted once their window has passed.
    rateLimitCounters: 'when the window ends',
    // How many rows one run will touch, so a backlog is cleared over days rather
    // than inside one request.
    batch: 200
};

// A pause switch, because the period is the owner's decision and not the code's.
// Setting RETENTION_PAUSED stops the automatic run and leaves every step in place,
// so a period can be reconsidered without deleting the machinery that enforces it.
// The admin route can still run it deliberately, and a dry run counts what a real
// run would remove without removing anything.
function paused(env) {
    const raw = String(((env || process.env || {}).RETENTION_PAUSED) || '').trim().toLowerCase();
    return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

const RUNS_TABLE = `CREATE TABLE IF NOT EXISTS retention_runs (
    day DATE NOT NULL PRIMARY KEY,
    started_at DATETIME NOT NULL,
    finished_at DATETIME NULL,
    summary_json TEXT NULL
)`;

let schemaPromise = null;

function ensureSchemaOnce() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            let connection;
            try {
                connection = await pool.getConnection();
                await connection.query(RUNS_TABLE);
                return true;
            } catch (err) {
                schemaPromise = null;
                throw err;
            } finally {
                if (connection) connection.release();
            }
        })();
    }
    return schemaPromise;
}

function todayKey(date) {
    const d = date || new Date();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + month + '-' + day;
}

// Claims today's run. One instance wins; the others get false and do nothing.
async function claimToday() {
    await ensureSchemaOnce();
    const [result] = await pool.execute(
        'INSERT IGNORE INTO retention_runs (day, started_at) VALUES (CURDATE(), NOW())'
    );
    return Number(result.affectedRows) === 1;
}

// Media whose deletion date has arrived: the file goes, the row keeps the record
// that it went.
async function purgeExpiredMedia(options) {
    const dry = !!(options && options.dryRun);
    const [rows] = await pool.execute(
        `SELECT id, public_id FROM measurement_media
         WHERE deleted_at IS NULL AND delete_after <= CURDATE()
         ORDER BY delete_after ASC LIMIT ${RULES.batch}`
    );
    if (dry) return { queued: rows.length, removed: 0, wouldRemove: rows.length, dryRun: true };
    let removed = 0;
    for (const row of rows) {
        if (await media.destroyUrl(row.public_id)) {
            await pool.execute('UPDATE measurement_media SET deleted_at = NOW() WHERE id = ?', [row.id]);
            removed += 1;
        }
    }
    return { queued: rows.length, removed: removed };
}

// Sheets belonging to an account that no longer exists. Their images go first so
// the public ids are not lost with the cascade, then the sheet and everything
// hanging off it.
async function purgeOrphanMeasurements(options) {
    const dry = !!(options && options.dryRun);
    const [profiles] = await pool.execute(
        `SELECT p.id FROM measurement_profiles p
         LEFT JOIN users u ON u.email = p.user_email
         WHERE u.id IS NULL AND p.updated_at < DATE_SUB(NOW(), INTERVAL ${RULES.orphanMeasurementDays} DAY)
         ORDER BY p.updated_at ASC LIMIT ${RULES.batch}`
    );
    if (profiles.length === 0) return { profiles: 0, images: 0 };
    if (dry) return { profiles: 0, images: 0, wouldRemove: profiles.length, dryRun: true };
    const ids = profiles.map((row) => row.id);
    const placeholders = ids.map(() => '?').join(',');
    let images = 0;
    try {
        const [mediaRows] = await pool.execute(
            'SELECT id, public_id FROM measurement_media WHERE profile_id IN (' + placeholders + ') AND deleted_at IS NULL',
            ids
        );
        for (const row of mediaRows) {
            if (await media.destroyUrl(row.public_id)) {
                images += 1;
            }
        }
    } catch (err) {
        // A deployment without the media table still purges the sheets.
        console.error('Retention could not read the measurement media:', err && err.message);
    }
    const [result] = await pool.execute(
        'DELETE FROM measurement_profiles WHERE id IN (' + placeholders + ')',
        ids
    );
    return { profiles: Number(result.affectedRows) || 0, images: images };
}

async function runSteps(options) {
    const dry = !!(options && options.dryRun);
    const summary = { orphanMeasurements: null, expiredMedia: null, rateLimitCounters: 0, failures: [] };
    if (dry) summary.dryRun = true;
    const steps = [
        ['orphanMeasurements', () => purgeOrphanMeasurements(options)],
        ['expiredMedia', () => purgeExpiredMedia(options)],
        // Rate-limit counters are pure bookkeeping and hold nothing about a person,
        // so a dry run leaves them alone rather than reporting a number it did not act on.
        ['rateLimitCounters', async () => { if (!dry) summary.rateLimitCounters = await rateLimit.purgeExpired(); }]
    ];
    for (const [name, step] of steps) {
        try {
            const outcome = await step();
            if (outcome !== undefined) summary[name] = outcome;
        } catch (err) {
            summary.failures.push({ step: name, error: (err && (err.code || err.message)) || 'unknown' });
            console.error('Retention step ' + name + ' failed:', err && err.message);
        }
    }
    return summary;
}

async function finishToday(summary) {
    try {
        await pool.execute(
            'UPDATE retention_runs SET finished_at = NOW(), summary_json = ? WHERE day = CURDATE()',
            [JSON.stringify(summary)]
        );
    } catch (err) {
        console.error('Retention could not record its summary:', err && err.message);
    }
}

// Runs today's retention now, whether or not it is due. Returns the summary, or
// null when another instance had already claimed the day.
async function runOnce(options) {
    const opts = options || {};
    if (opts.dryRun) {
        // Nothing is claimed and nothing is recorded: a dry run must leave no trace
        // that could stop today's real run from happening.
        return await runSteps({ dryRun: true });
    }
    if (!opts.force) {
        const claimed = await claimToday();
        if (!claimed) return null;
    } else {
        await ensureSchemaOnce();
        await pool.execute(
            'INSERT INTO retention_runs (day, started_at) VALUES (CURDATE(), NOW()) ON DUPLICATE KEY UPDATE started_at = NOW()'
        );
    }
    const summary = await runSteps();
    await finishToday(summary);
    return summary;
}

// Called on every request. One cheap query per process per day; when the day has
// turned, the work is done before the request is answered so a serverless host
// cannot freeze it half way.
let checkedDay = null;
async function maybeRun() {
    if (paused()) {
        // Paused is not the same as done: the day is left unclaimed, so lifting the
        // pause runs the day's retention on the next request.
        return { paused: true, ran: false };
    }
    const today = todayKey();
    if (checkedDay === today) return null;
    checkedDay = today;
    try {
        const summary = await runOnce();
        return summary;
    } catch (err) {
        // The day stays marked so a broken run is not retried on every request.
        console.error('Daily retention could not run:', err && err.message);
        return null;
    }
}

async function status() {
    await ensureSchemaOnce();
    const [rows] = await pool.execute(
        'SELECT day, started_at, finished_at, summary_json FROM retention_runs ORDER BY day DESC LIMIT 7'
    );
    return rows.map((row) => {
        let summary = null;
        try { summary = row.summary_json ? JSON.parse(row.summary_json) : null; } catch (err) { summary = null; }
        return {
            day: row.day instanceof Date ? todayKey(row.day) : String(row.day),
            started_at: row.started_at,
            finished_at: row.finished_at,
            summary: summary
        };
    });
}

module.exports = { RULES, paused, maybeRun, runOnce, status, ensureSchemaOnce, todayKey };
