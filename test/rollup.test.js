// The daily rollup: which day it means, and that test orders stay out of the numbers.
const test = require('node:test');
const assert = require('node:assert');
const rollup = require('../backend/lib/rollup');

test('yesterday is the day before, across a month boundary', () => {
    assert.equal(rollup.yesterdayKey(new Date('2026-03-01T09:00:00')), '2026-02-28');
    assert.equal(rollup.yesterdayKey(new Date('2026-01-01T09:00:00')), '2025-12-31');
});

test('every metric is computed, and only from queries that exclude test orders', async () => {
    const queries = [];
    const pool = {
        query: async (sql, params) => {
            queries.push({ sql: String(sql), params: params });
            return [[{ n: 3 }]];
        }
    };
    const result = await rollup.countsFor('2026-12-18', { pool: pool });
    assert.deepEqual(Object.keys(result.metrics).sort(), rollup.METRICS.slice().sort());
    const orderQueries = queries.filter((q) => /FROM orders/.test(q.sql));
    assert.equal(orderQueries.length, 2);
    for (const q of orderQueries) {
        assert.match(q.sql, /is_test_order/);
        assert.match(q.sql, /payment_simulated/);
        assert.match(q.sql, /simulated/);
    }
    // The day is the Cairo day as a UTC window: 2026-12-18 in Cairo is
    // 2026-12-17T22:00Z to 2026-12-18T22:00Z, not the UTC day.
    assert.equal(queries[0].params[0].toISOString(), '2026-12-17T22:00:00.000Z');
    assert.equal(queries[0].params[1].toISOString(), '2026-12-18T22:00:00.000Z');
    const transactionQuery = queries.find((q) => /FROM transactions/.test(q.sql));
    assert.match(transactionQuery.sql, /simulated/);
});

test('a stored day replaces that day, it does not add a second row', async () => {
    const writes = [];
    const pool = {
        query: async (sql, params) => {
            if (/INSERT INTO daily_rollup/.test(String(sql))) writes.push(params);
            return [[{ n: 1 }]];
        }
    };
    await rollup.computeDay('2026-12-18', { pool: pool });
    assert.equal(writes.length, rollup.METRICS.length);
    for (const params of writes) {
        assert.equal(params[0], '2026-12-18');
        assert.ok(rollup.METRICS.includes(params[1]));
    }
});
