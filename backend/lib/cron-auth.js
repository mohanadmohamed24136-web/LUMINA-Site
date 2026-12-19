// Who is allowed to make the clock tick.
//
// One shared secret, held in the deployment's environment as CRON_SECRET, compared in
// constant time. Two headers are accepted because two schedulers use two conventions:
// Vercel's cron sends `Authorization: Bearer <CRON_SECRET>`, and anything else can send
// `x-cron-secret`.
//
// No secret configured means the route does not run. An unauthenticated job runner is
// a way to make the site delete things on demand, so the failure mode is closed.

const crypto = require('crypto');

function presented(req) {
    const direct = req.get ? req.get('x-cron-secret') : null;
    if (direct) return String(direct).trim();
    const authorization = (req.get && req.get('authorization')) || '';
    const match = /^Bearer\s+(.+)$/i.exec(String(authorization));
    return match ? match[1].trim() : '';
}

function matches(presentedSecret, expected) {
    const a = String(presentedSecret || '');
    const b = String(expected || '');
    if (!a || !b) return false;
    const left = Buffer.from(a, 'utf8');
    const right = Buffer.from(b, 'utf8');
    if (left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
}

module.exports = { presented, matches };
