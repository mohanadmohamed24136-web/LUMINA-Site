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
