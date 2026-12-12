// backend/middleware/auth.js
// Session authentication for LUMINA.
//
// How it works
//   - Login verifies the password with bcrypt in the route, then calls
//     setSessionCookie(res, user.id, user.password).
//   - The cookie holds a signed token: base64url(payload).base64url(HMAC-SHA256).
//     The payload is { uid, pv, exp }. pv is a short fingerprint of the stored
//     bcrypt hash, so changing a password invalidates every existing session.
//   - attachSession reads the cookie (or an Authorization: Bearer token), checks
//     the signature and the expiry, loads the user from the database and sets
//     req.user. A deleted user, a demoted admin or a new password therefore takes
//     effect on the next request, not at token expiry.
//   - The role used for authorisation always comes from that database row. The
//     client cannot send it, and no cookie carries it.
//
// No new dependency: signing uses Node's built-in crypto.

const crypto = require('crypto');
const pool = require('../config/db');

const COOKIE_NAME = 'lumina_session';
const HINT_COOKIE = 'lumina_session_hint';
const TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSecret() {
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) {
        throw new Error('SESSION_SECRET is missing or shorter than 32 characters. Set it before starting the server.');
    }
    return secret;
}

// Called once at boot so a missing secret fails the deployment, not the first
// sign-in. Throws the same message getSecret would.
function assertSecretConfigured() {
    getSecret();
}

// Non-throwing form, for boot. A serverless host runs the whole API as one
// function, so throwing here takes down every route, including the ones that
// never touch a session. Without a secret the session routes fail closed on
// their own: verifySession cannot verify and sign-in refuses, while the rest of
// the site keeps serving.
function isSecretConfigured() {
    try {
        getSecret();
        return true;
    } catch (err) {
        return false;
    }
}

function b64url(input) {
    return Buffer.from(input).toString('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(value) {
    return Buffer.from(String(value).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function fingerprint(passwordHash) {
    // The stored value is already a salted bcrypt hash, so this only reveals
    // whether that hash has changed, never the password.
    return crypto.createHash('sha256').update(String(passwordHash)).digest('base64url').slice(0, 22);
}

function signSession(userId, passwordHash) {
    const payload = b64url(JSON.stringify({
        uid: Number(userId),
        pv: fingerprint(passwordHash),
        exp: Math.floor(Date.now() / 1000) + TTL_SECONDS
    }));
    const mac = b64url(crypto.createHmac('sha256', getSecret()).update(payload).digest());
    return `${payload}.${mac}`;
}

function verifySession(token) {
    if (typeof token !== 'string' || token.indexOf('.') === -1) return null;
    const separator = token.lastIndexOf('.');
    const payload = token.slice(0, separator);
    const mac = token.slice(separator + 1);
    if (!payload || !mac) return null;

    const expected = b64url(crypto.createHmac('sha256', getSecret()).update(payload).digest());
    const givenBuffer = Buffer.from(mac);
    const expectedBuffer = Buffer.from(expected);
    if (givenBuffer.length !== expectedBuffer.length) return null;
    if (!crypto.timingSafeEqual(givenBuffer, expectedBuffer)) return null;

    let body;
    try {
        body = JSON.parse(fromB64url(payload).toString('utf8'));
    } catch (err) {
        return null;
    }
    if (!body || !Number.isInteger(body.uid)) return null;
    if (!Number.isInteger(body.exp) || body.exp * 1000 <= Date.now()) return null;
    return body;
}

function readCookie(req, name) {
    const header = req.headers && req.headers.cookie;
    if (!header) return null;
    const parts = header.split(';');
    for (const part of parts) {
        const index = part.indexOf('=');
        if (index === -1) continue;
        if (part.slice(0, index).trim() === name) {
            return decodeURIComponent(part.slice(index + 1).trim());
        }
    }
    return null;
}

function readBearer(req) {
    const header = req.headers && req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    return header.slice(7).trim() || null;
}

function cookieAttributes() {
    // Vercel runs the API with NODE_ENV set, but the flag is what actually tells us
    // the site is served over HTTPS; without it the session cookie would travel
    // without Secure on a production host that did not set NODE_ENV.
    const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
    const secure = isProduction ? '; Secure' : '';
    return `Path=/; SameSite=Lax${secure}`;
}

function setSessionCookie(res, userId, passwordHash) {
    const token = signSession(userId, passwordHash);
    res.append('Set-Cookie', `${COOKIE_NAME}=${token}; HttpOnly; ${cookieAttributes()}; Max-Age=${TTL_SECONDS}`);
    // Readable by JavaScript on purpose, and only as a presence flag so the
    // existing page guards can tell "probably signed in" from "signed out"
    // without a round trip. It carries no identity and nothing trusts it.
    res.append('Set-Cookie', `${HINT_COOKIE}=1; ${cookieAttributes()}; Max-Age=${TTL_SECONDS}`);
}

function clearSessionCookie(res) {
    res.append('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; ${cookieAttributes()}; Max-Age=0`);
    res.append('Set-Cookie', `${HINT_COOKIE}=; ${cookieAttributes()}; Max-Age=0`);
}

async function loadUserById(userId) {
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [userId]);
    return rows[0] || null;
}

// Runs on every request. Never rejects a request on its own: it only establishes
// who is asking. The guards below decide what that is allowed to do.
async function attachSession(req, res, next) {
    req.user = null;
    const token = readCookie(req, COOKIE_NAME) || readBearer(req);
    if (!token) return next();

    let body = null;
    try {
        body = verifySession(token);
    } catch (err) {
        // A token that cannot be verified is a bad session, not a server fault.
        // Answer as anonymous so the route returns 401, and never reject here:
        // Express 4 does not catch a rejected promise from middleware.
        console.error('Session verify failed:', err.message);
        clearSessionCookie(res);
        return next();
    }
    if (!body) {
        clearSessionCookie(res);
        return next();
    }

    try {
        const user = await loadUserById(body.uid);
        if (!user) {
            clearSessionCookie(res);
            return next();
        }
        if (fingerprint(user.password) !== body.pv) {
            // Password changed since this token was issued.
            clearSessionCookie(res);
            return next();
        }
        // Never hand the password hash or the verification token to a route.
        const { password, verificationToken, ...safeUser } = user;
        req.user = safeUser;
        next();
    } catch (err) {
        next(err);
    }
}

function requireAuth(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    next();
}

function requireAdmin(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
    next();
}

function requireDesigner(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role !== 'designer' && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Designer access required' });
    }
    next();
}

module.exports = {
    COOKIE_NAME,
    HINT_COOKIE,
    TTL_SECONDS,
    attachSession,
    assertSecretConfigured,
    isSecretConfigured,
    requireAuth,
    requireAdmin,
    requireDesigner,
    setSessionCookie,
    clearSessionCookie,
    signSession,
    verifySession,
    readCookie
};
