// Rate limits that survive a restart.
//
// The image route used to count requests in a Map in memory. On a serverless host
// every cold start emptied it, several instances each had their own, and a caller
// only had to wait for a new instance to get a fresh allowance. A limit that a
// restart erases is not a limit.
//
// So the counter lives in the database, in one row per bucket, and the bucket name
// carries the window it belongs to: a fixed window of N seconds is
// floor(now / N), so a request only ever increments the row for the window it is
// in, and nothing has to be reset. Old rows are deleted by the daily retention
// run.
//
// Two things are deliberately not read here: the X-Forwarded-For header and any
// other client-supplied address. The address comes from Express's req.ip, which
// the host's proxy chain fills in. And every limited route is keyed on something
// the caller cannot rotate as cheaply as a header, such as the account the attempt
// is against: rotating an address does not buy a second allowance on the same
// account.
//
// If the database cannot answer, the limiter lets the request through and logs it.
// A database that is down already stops the route from doing its work, and a
// limiter that fails closed would turn a slow database into a site-wide outage.

const crypto = require('crypto');
const pool = require('../config/db');

const TABLE = 'rate_limit_counters';

const CREATE_SQL = `CREATE TABLE IF NOT EXISTS ${TABLE} (
    bucket CHAR(64) NOT NULL PRIMARY KEY,
    hits INT NOT NULL DEFAULT 0,
    expires_at DATETIME NOT NULL,
    INDEX idx_expires (expires_at)
)`;

let schemaPromise = null;

function ensureSchemaOnce() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            let connection;
            try {
                connection = await pool.getConnection();
                await connection.query(CREATE_SQL);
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

// Which fixed window a moment belongs to. Pure, so a test can pin it.
function windowIndex(nowMs, windowSeconds) {
    return Math.floor(nowMs / 1000 / Math.max(1, Number(windowSeconds) || 1));
}

// A bucket is one hashed key inside one window of one named limit. The key is
// hashed so an email address or an IP is not stored in this table in the clear,
// and so the row name stays inside the column width whatever the key was.
function bucketFor(name, key, windowSeconds, nowMs) {
    const index = windowIndex(nowMs, windowSeconds);
    const digest = crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 32);
    return (String(name).slice(0, 18) + ':' + index + ':' + digest).slice(0, 64);
}

// Whether a count is over its limit, and how long until the window turns over.
function decide(hits, limit, windowSeconds, nowMs) {
    const remaining = Math.max(0, limit - hits);
    const windowMs = Math.max(1, Number(windowSeconds) || 1) * 1000;
    const nextWindowMs = (windowIndex(nowMs, windowSeconds) + 1) * windowMs;
    return {
        allowed: hits <= limit,
        remaining: remaining,
        retryAfter: Math.max(1, Math.ceil((nextWindowMs - nowMs) / 1000))
    };
}

// Counts one hit against a key and says whether it is allowed.
async function consume(name, key, limit, windowSeconds, nowMs) {
    const now = nowMs || Date.now();
    const bucket = bucketFor(name, key, windowSeconds, now);
    await ensureSchemaOnce();
    const expiresAt = new Date((windowIndex(now, windowSeconds) + 2) * Math.max(1, Number(windowSeconds) || 1) * 1000);
    await pool.execute(
        `INSERT INTO ${TABLE} (bucket, hits, expires_at) VALUES (?, 1, ?)
         ON DUPLICATE KEY UPDATE hits = hits + 1, expires_at = VALUES(expires_at)`,
        [bucket, expiresAt]
    );
    const [rows] = await pool.execute(`SELECT hits FROM ${TABLE} WHERE bucket = ?`, [bucket]);
    const hits = rows.length ? Number(rows[0].hits) || 1 : 1;
    const verdict = decide(hits, limit, windowSeconds, now);
    return Object.assign({ hits: hits, limit: limit }, verdict);
}

// The address to count against, as the host's proxy chain reports it. An IPv4
// address arriving inside an IPv6 wrapper is the same caller as the bare form.
function clientIp(req) {
    let ip = (req && (req.ip || (req.socket && req.socket.remoteAddress))) || 'unknown';
    ip = String(ip).replace(/^::ffff:/i, '');
    return ip || 'unknown';
}

// The account an attempt is against, normalised so "A@B.com " and "a@b.com" are
// one key. Only ever used as a limit key, never returned to a caller.
function emailKey(value) {
    const text = String(value || '').trim().toLowerCase();
    if (!text || text.length > 254) return null;
    return 'email:' + text;
}

function describeWait(seconds) {
    const value = Math.max(1, Number(seconds) || 1);
    if (value < 60) return value + ' seconds';
    const minutes = Math.ceil(value / 60);
    return minutes + ' minute' + (minutes === 1 ? '' : 's');
}

// The middleware. `keys` returns every key this request counts against; all of
// them are incremented, and the first one over its limit blocks the request.
function limiter(options) {
    const settings = options || {};
    const name = settings.name || 'limit';
    const limit = Number(settings.limit) || 1;
    const windowSeconds = Number(settings.windowSeconds) || 900;
    const keysOf = typeof settings.keys === 'function'
        ? settings.keys
        : function (req) { return ['ip:' + clientIp(req)]; };

    return async function rateLimit(req, res, next) {
        try {
            const keys = [].concat(keysOf(req) || []).filter(Boolean);
            for (const key of keys) {
                const verdict = await consume(name, key, limit, windowSeconds);
                if (!verdict.allowed) {
                    if (typeof settings.onBlocked === 'function') {
                        try { settings.onBlocked(req, verdict); } catch (ignored) { /* never block on a hook */ }
                    }
                    res.setHeader('Retry-After', String(verdict.retryAfter));
                    return res.status(429).json({
                        error: settings.message || ('Too many attempts. Try again in ' + describeWait(verdict.retryAfter) + '.'),
                        code: 'rate_limited',
                        retryAfter: verdict.retryAfter
                    });
                }
            }
            next();
        } catch (err) {
            // Fail open, loudly. See the note at the top of this file.
            console.error('Rate limiter unavailable for ' + name + '; the request was allowed:', err && err.message);
            next();
        }
    };
}

// Removes counters whose window has passed. Called by the daily retention run.
async function purgeExpired() {
    await ensureSchemaOnce();
    const [result] = await pool.execute(`DELETE FROM ${TABLE} WHERE expires_at < NOW()`);
    return Number(result.affectedRows) || 0;
}

module.exports = {
    limiter,
    consume,
    purgeExpired,
    clientIp,
    emailKey,
    describeWait,
    bucketFor,
    windowIndex,
    decide,
    TABLE
};
