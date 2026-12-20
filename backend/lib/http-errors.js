// What a failed request tells the client, and what it tells us.
//
// Before this, 120-odd handlers answered with the raw error text, so a database
// error reached the browser as "ER_NO_SUCH_TABLE: Table 'test.x' doesn't exist"
// or a stack-shaped message naming internal columns. That is a map of the system
// handed to whoever asks, and it is useless to a customer anyway.
//
// The rule now: the client gets a short sentence in plain language plus a
// reference. The real error, with the same reference, goes to the server log, so
// a person reporting "ref-3f2a91b0" can be matched to the line that caused it.
//
// An error that this codebase raised on purpose for the caller (a validation
// message, "A made-to-measure piece needs a lead time") carries `expose = true`
// and its own message is sent as written. Anything else is treated as internal,
// whatever its status code.

const crypto = require('crypto');

const DEFAULT_MESSAGES = {
    400: 'That request could not be accepted.',
    401: 'Sign in to continue.',
    403: 'You are not allowed to do that.',
    404: 'That was not found.',
    405: 'That method is not allowed here.',
    409: 'That clashes with something already saved.',
    413: 'That file is too large.',
    415: 'That file type is not accepted.',
    429: 'Too many attempts. Wait a moment and try again.',
    500: 'Something went wrong on our side. Nothing was saved.',
    502: 'A service we depend on did not answer. Nothing was saved.',
    503: 'That is not available right now.'
};

// A reference short enough to read down a phone line, long enough not to collide
// in a day's log.
function newReference() {
    return 'ref-' + crypto.randomBytes(5).toString('hex');
}

// Only errors we raised ourselves may speak to the client.
function isPublic(err) {
    return Boolean(err && err.expose === true && typeof err.message === 'string' && err.message.trim() !== '');
}

function statusOf(err) {
    const status = Number(err && err.status);
    if (Number.isInteger(status) && status >= 400 && status <= 599) return status;
    return 500;
}

// The database's own code (ER_NO_SUCH_TABLE, ECONNREFUSED) is worth keeping in the
// log next to the reference; the message may carry column names and is not.
function codeOf(err) {
    if (!err) return 'unknown';
    return String(err.code || err.errno || err.name || 'error');
}

function messageFor(status, err) {
    if (isPublic(err)) return err.message;
    return DEFAULT_MESSAGES[status] || DEFAULT_MESSAGES[500];
}

function describe(req) {
    if (!req) return 'no request';
    const method = req.method || '?';
    const path = req.originalUrl || req.url || '?';
    // The query string can hold an email; the path alone locates the handler.
    return method + ' ' + String(path).split('?')[0];
}

function logFailure(reference, context, status, err) {
    const code = codeOf(err);
    const message = err && err.message ? String(err.message) : '(no message)';
    console.error('[' + reference + '] ' + context + ' failed with ' + status + ' (' + code + '): ' + message);
    if (err && err.stack && status >= 500) {
        console.error('[' + reference + '] ' + err.stack);
    }
}

// Sends the failure. Returns nothing on purpose: a handler that calls this is done.
function fail(res, req, err, options) {
    const opts = options || {};
    const status = opts.status || statusOf(err);
    const reference = newReference();
    logFailure(reference, opts.context || describe(req), status, err);
    if (res.headersSent) {
        try { res.end(); } catch (ignored) { /* the socket is already gone */ }
        return;
    }
    const body = {
        error: opts.message || messageFor(status, err),
        reference: reference
    };
    // An error raised on purpose carries its own code, so the page can choose the
    // wording instead of printing a sentence written for nobody in particular.
    // Only a code set on purpose leaves the server. A database's own code names
    // internals and stays in the log.
    const raised = err && typeof err.publicCode === 'string' ? err.publicCode : null;
    if (opts.code || raised) body.code = opts.code || raised;
    if (err && err.params) body.params = err.params;
    if (opts.extra) Object.assign(body, opts.extra);
    res.status(status).json(body);
}

// Upload failures. Multer's own codes are ours to translate: they describe the
// limit that was hit, not the inside of the server.
function uploadMessage(err) {
    const code = err && err.code;
    if (code === 'LIMIT_FILE_SIZE') return 'That file is too large. The limit is 10 MB.';
    if (code === 'LIMIT_FILE_COUNT') return 'Too many files. Five images at most.';
    if (code === 'LIMIT_UNEXPECTED_FILE') return 'That file was not expected in this form.';
    if (isPublic(err)) return err.message;
    return 'That upload could not be accepted.';
}

function failUpload(res, req, err) {
    const status = err && err.code && String(err.code).startsWith('LIMIT_') ? 400 : (err && err.expose ? statusOf(err) : 500);
    return fail(res, req, err, { status: status, message: uploadMessage(err) });
}

// The Express error middleware. Kept here so the same rule applies to anything
// thrown outside a route handler.
function expressErrorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
    fail(res, req, err);
}

module.exports = {
    fail,
    failUpload,
    expressErrorHandler,
    newReference,
    isPublic,
    codeOf,
    DEFAULT_MESSAGES
};
