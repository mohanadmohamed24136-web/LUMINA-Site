// The job scheduler: what counts as due, and what gets written down when a job runs.
const test = require('node:test');
const assert = require('node:assert');
const jobs = require('../backend/lib/jobs');

function fakePool(rows) {
    const state = { queries: [], rows: rows || [] };
    return {
        state: state,
        query: async (sql, params) => {
            const text = String(sql);
            state.queries.push({ sql: text, params: params || null });
            if (/SELECT \* FROM jobs/.test(text)) return [state.rows];
            if (/INSERT INTO jobs/.test(text)) return [{ affectedRows: 1 }];
            return [{ affectedRows: 1, insertId: 1 }];
        }
    };
}

test('a job that has never run is due', () => {
    assert.equal(jobs.isDue(null), true);
    assert.equal(jobs.isDue({ enabled: 1, interval_minutes: 60, last_started_at: null }), true);
});

test('a disabled job is never due', () => {
    assert.equal(jobs.isDue({ enabled: 0, interval_minutes: 60, last_started_at: null }), false);
});

test('a job is due only after its interval', () => {
    const started = new Date('2026-12-19T10:00:00Z');
    const row = { enabled: 1, interval_minutes: 60, last_started_at: started, last_finished_at: new Date('2026-12-19T10:00:05Z') };
    assert.equal(jobs.isDue(row, '2026-12-19T10:30:00Z'), false);
    assert.equal(jobs.isDue(row, '2026-12-19T11:00:01Z'), true);
});

// Vercel calls the cron route at the same minute every day and drifts by seconds. A tick
// that arrives a few seconds early is the same tick: on 22 and 24 December a five- and a
// two-second-early tick was read as "not due" and the daily rollup skipped a whole day.
test('a tick that arrives seconds early still counts as the same tick', () => {
    const started = new Date('2026-12-19T10:00:00Z');
    const row = { enabled: 1, interval_minutes: 60, last_started_at: started, last_finished_at: new Date('2026-12-19T10:00:05Z') };
    assert.equal(jobs.isDue(row, '2026-12-19T10:59:55Z'), true, 'five seconds early is due');
    assert.equal(jobs.isDue(row, '2026-12-19T10:59:59Z'), true, 'one second early is due');
    // The grace is a grace, not a shorter interval: five minutes before is the edge, and
    // anything earlier than that is still not due.
    assert.equal(jobs.isDue(row, '2026-12-19T10:55:00Z'), true, 'exactly at the edge');
    assert.equal(jobs.isDue(row, '2026-12-19T10:54:59Z'), false, 'before the edge');
});

test('the grace cannot make a job run twice inside its own interval', () => {
    // The tightest case: an hourly job that ran five minutes early. The next tick, an
    // hour of clock later, is a minute after that run and must not be due.
    const early = { enabled: 1, interval_minutes: 60, last_started_at: new Date('2026-12-19T10:55:00Z'), last_finished_at: new Date('2026-12-19T10:55:02Z') };
    assert.equal(jobs.isDue(early, '2026-12-19T11:00:00Z'), false, 'five minutes after an early run is too soon');
    assert.equal(jobs.isDue(early, '2026-12-19T11:49:59Z'), false, 'still inside the interval');
    assert.equal(jobs.isDue(early, '2026-12-19T11:50:00Z'), true, 'an hour minus the grace after the early run');
    assert.ok(jobs.EARLY_GRACE_MS < 60 * 60 * 1000 / 4, 'the grace stays well inside the shortest interval');
});

test('a job that started and never finished is not started again', () => {
    const row = {
        enabled: 1,
        interval_minutes: 1,
        last_started_at: new Date('2026-12-19T10:00:00Z'),
        last_finished_at: new Date('2026-12-19T09:59:00Z')
    };
    assert.equal(jobs.isDue(row, '2026-12-19T12:00:00Z'), false);
});

test('runJob records a running row, then the outcome', async () => {
    jobs.reset();
    jobs.register('demo', 60, async () => ({ did: 'something' }));
    const pool = fakePool([{ name: 'demo', interval_minutes: 60, enabled: 1, last_started_at: null }]);
    const result = await jobs.runJob('demo', { pool: pool });
    assert.equal(result.status, 'ok');
    assert.deepEqual(result.summary, { did: 'something' });
    const sqls = pool.state.queries.map((q) => q.sql);
    assert.ok(sqls.some((s) => /UPDATE jobs SET last_started_at/.test(s)), 'started is recorded first');
    assert.ok(sqls.some((s) => /last_status = \?/.test(s) && /run_count = run_count \+ 1/.test(s)), 'the finish is recorded');
});

test('a job that throws is recorded as failed and does not throw', async () => {
    jobs.reset();
    jobs.register('broken', 60, async () => { throw new Error('nope'); });
    const pool = fakePool([{ name: 'broken', interval_minutes: 60, enabled: 1, last_started_at: null }]);
    const result = await jobs.runJob('broken', { pool: pool });
    assert.equal(result.status, 'failed');
    assert.match(result.error, /nope/);
    const failed = pool.state.queries.find((q) => /fail_count = fail_count \+ 1/.test(q.sql));
    assert.ok(failed, 'the failure is recorded');
    assert.equal(failed.params[0], 'failed');
});

test('runDue runs only the jobs whose interval has passed', async () => {
    jobs.reset();
    const ran = [];
    jobs.register('due-now', 60, async () => { ran.push('due-now'); return {}; });
    jobs.register('not-yet', 60, async () => { ran.push('not-yet'); return {}; });
    const pool = fakePool([
        { name: 'due-now', interval_minutes: 60, enabled: 1, last_started_at: null },
        { name: 'not-yet', interval_minutes: 60, enabled: 1, last_started_at: new Date(), last_finished_at: new Date() }
    ]);
    const result = await jobs.runDue({ pool: pool });
    assert.deepEqual(result.due, ['due-now']);
    assert.deepEqual(ran, ['due-now']);
    assert.equal(result.results.length, 1);
});

test('an unknown job name is an error, not a silent success', async () => {
    jobs.reset();
    await assert.rejects(() => jobs.runJob('missing', { pool: fakePool([]) }), /No such job/);
});
