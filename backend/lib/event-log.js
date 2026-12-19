// What happened, in order, never rewritten.
//
// The site already records the state of things (an order's stage, a job's last run).
// This is the other half: the fact that something happened at a time, which state
// columns lose the moment they change. A row here is written once. There is no update
// and no delete in this module, on purpose: a log that can be edited is not a log.
//
// TiDB has no triggers, so the rule is kept here rather than enforced by the database.
// If a row is ever wrong, the correction is another row that says so.

const defaultPool = require('../config/db');

function text(value, limit) {
    if (value === null || value === undefined) return null;
    return String(value).slice(0, limit);
}

async function record(type, fields, options) {
    const opts = options || {};
    const db = opts.pool || defaultPool;
    const entry = fields || {};
    const [result] = await db.query(
        'INSERT INTO event_log (occurred_at, type, subject, actor, data_json) VALUES (NOW(), ?, ?, ?, ?)',
        [
            text(type, 80),
            text(entry.subject, 120),
            text(entry.actor, 120),
            entry.data === undefined || entry.data === null ? null : JSON.stringify(entry.data)
        ]
    );
    return { id: result.insertId, type: text(type, 80) };
}

async function recent(limit, options) {
    const db = (options && options.pool) || defaultPool;
    const count = Math.min(Math.max(Number(limit) || 50, 1), 500);
    const [rows] = await db.query(
        'SELECT id, occurred_at, type, subject, actor, data_json FROM event_log ORDER BY id DESC LIMIT ' + count
    );
    return rows.map((row) => ({
        id: Number(row.id),
        occurred_at: row.occurred_at,
        type: row.type,
        subject: row.subject,
        actor: row.actor,
        data: row.data_json ? JSON.parse(row.data_json) : null
    }));
}

async function countOfType(type, options) {
    const db = (options && options.pool) || defaultPool;
    const [rows] = await db.query('SELECT COUNT(*) AS n FROM event_log WHERE type = ?', [type]);
    return Number(rows[0].n);
}

module.exports = { record, recent, countOfType };
