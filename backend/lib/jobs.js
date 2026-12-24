// Scheduled work that runs because a clock said so, not because someone opened a page.
//
// Every job is a row in `jobs` and a function in the registry. One authenticated route
// asks this module which jobs are due; each job records when it last ran, whether it
// worked and what it said. A job that has never run is due. A job that failed is due
// again on its next window rather than immediately, so a broken job cannot spin.
//
// The table belongs to backend/migrations/002_jobs_events_rollup.sql. This module never
// creates schema: the migration runner is the one way a table appears from now on.
//
// The pool is injectable so the logic can be tested without a database, the same way
// the migration runner is tested.

const defaultPool = require('../config/db');

// name -> { intervalMinutes, run }
const registry = new Map();

function register(name, intervalMinutes, run) {
    if (!name || typeof run !== 'function') throw new Error('register needs a name and a function');
    registry.set(name, { intervalMinutes: Number(intervalMinutes), run: run });
}

function registered() {
    return Array.from(registry.keys());
}

function get(name) {
    return registry.get(name) || null;
}

// Puts every registered job in the table so an operator can see it before it has ever
// run, and so changing an interval in code reaches the database on the next request.
async function syncRegistry(pool) {
    const db = pool || defaultPool;
    for (const [name, job] of registry) {
        await db.query(
            'INSERT INTO jobs (name, interval_minutes) VALUES (?, ?) ON DUPLICATE KEY UPDATE interval_minutes = VALUES(interval_minutes)',
            [name, job.intervalMinutes]
        );
    }
}

// A tick that lands a few seconds early is the same tick.
//
// The scheduler is a host's clock, not ours: Vercel calls this route at the same minute
// every day and drifts by seconds either way. On 22 December the daily tick arrived five
// seconds early and on 24 December two seconds early, both were read as "not due", and
// the daily rollup skipped a whole day each time.
//
// Five minutes, chosen rather than picked: it is sixty times the largest drift observed
// (five seconds), and a twelfth of the shortest interval any job uses (an hour), so the
// tightest gap two runs can have is fifty minutes and no job can run twice inside its own
// interval. A late tick needs no help: lateness already satisfies the condition.
const EARLY_GRACE_MS = 5 * 60 * 1000;

// Due means: enabled, and either it has never run or its interval has passed since it
// last started. A job that started and never finished is not started again.
function isDue(row, now) {
    if (!row) return true;
    if (Number(row.enabled) !== 1) return false;
    if (!row.last_started_at) return true;
    if (row.last_finished_at && new Date(row.last_started_at) > new Date(row.last_finished_at)) return false;
    const started = new Date(row.last_started_at).getTime();
    const due = started + Number(row.interval_minutes) * 60 * 1000;
    return (now ? new Date(now).getTime() : Date.now()) >= due - EARLY_GRACE_MS;
}

async function dueJobs(options) {
    const opts = options || {};
    const db = opts.pool || defaultPool;
    await syncRegistry(db);
    const [rows] = await db.query('SELECT * FROM jobs');
    const byName = new Map(rows.map((row) => [row.name, row]));
    const due = [];
    for (const name of registry.keys()) {
        if (isDue(byName.get(name), opts.now)) due.push(name);
    }
    return due;
}

// Runs one job and records what happened, whatever happened.
async function runJob(name, options) {
    const opts = options || {};
    const db = opts.pool || defaultPool;
    const job = registry.get(name);
    if (!job) throw new Error('No such job: ' + name);
    await syncRegistry(db);
    const now = opts.now ? new Date(opts.now) : new Date();
    await db.query('UPDATE jobs SET last_started_at = ?, last_status = ? WHERE name = ?', [now, 'running', name]);
    try {
        const summary = await job.run(opts);
        await db.query(
            'UPDATE jobs SET last_finished_at = NOW(), last_status = ?, last_error = NULL, last_summary = ?, run_count = run_count + 1 WHERE name = ?',
            ['ok', summary === undefined ? null : JSON.stringify(summary), name]
        );
        return { name: name, status: 'ok', summary: summary === undefined ? null : summary };
    } catch (err) {
        await db.query(
            'UPDATE jobs SET last_finished_at = NOW(), last_status = ?, last_error = ?, fail_count = fail_count + 1 WHERE name = ?',
            ['failed', String((err && err.message) || err).slice(0, 500), name]
        );
        return { name: name, status: 'failed', error: String((err && err.message) || err) };
    }
}

// What the cron route calls. Sequential on purpose: two jobs touching the same rows at
// the same moment is a problem nobody is awake to debug.
async function runDue(options) {
    const due = await dueJobs(options);
    const results = [];
    for (const name of due) {
        results.push(await runJob(name, options));
    }
    return { due: due, results: results };
}

async function status(options) {
    const db = (options && options.pool) || defaultPool;
    await syncRegistry(db);
    const [rows] = await db.query('SELECT * FROM jobs ORDER BY name ASC');
    return rows.map((row) => ({
        name: row.name,
        interval_minutes: Number(row.interval_minutes),
        enabled: Number(row.enabled) === 1,
        last_started_at: row.last_started_at,
        last_finished_at: row.last_finished_at,
        last_status: row.last_status,
        last_error: row.last_error,
        last_summary: row.last_summary,
        run_count: Number(row.run_count),
        fail_count: Number(row.fail_count)
    }));
}

function reset() {
    registry.clear();
}

module.exports = { EARLY_GRACE_MS, register, registered, get, syncRegistry, isDue, dueJobs, runJob, runDue, status, reset };
