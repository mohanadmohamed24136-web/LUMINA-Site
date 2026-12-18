const test = require('node:test');
const assert = require('node:assert');
const httpErrors = require('../backend/lib/http-errors');

function fakeRes() {
    return {
        headersSent: false,
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
        end() { this.ended = true; }
    };
}

const req = { method: 'GET', originalUrl: '/api/orders?email=a@b.com' };

function quietly(fn) {
    const original = console.error;
    const lines = [];
    console.error = (...args) => lines.push(args.join(' '));
    try { fn(); } finally { console.error = original; }
    return lines;
}

test('a database error never reaches the client, and the log keeps it under the reference', () => {
    const res = fakeRes();
    const dbError = new Error("ER_NO_SUCH_TABLE: Table 'test.measurement_media' doesn't exist");
    dbError.code = 'ER_NO_SUCH_TABLE';
    quietly(() => httpErrors.fail(res, req, dbError));
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.error, httpErrors.DEFAULT_MESSAGES[500]);
    assert.match(res.body.reference, /^ref-[0-9a-f]{10}$/);
    assert.equal(String(res.body.error).includes('ER_NO_SUCH_TABLE'), false);
    assert.equal(String(res.body.error).includes('measurement_media'), false);
    assert.equal(res.body.details, undefined);
});

test('the log line carries the reference and the real message', () => {
    const res = fakeRes();
    const err = new Error('connect ECONNREFUSED 10.0.0.5:4000');
    err.code = 'ECONNREFUSED';
    const original = console.error;
    const lines = [];
    console.error = (...args) => lines.push(args.join(' '));
    try { httpErrors.fail(res, req, err); } finally { console.error = original; }
    const joined = lines.join('\n');
    assert.ok(joined.includes(res.body.reference), 'the reference must be in the log');
    assert.ok(joined.includes('ECONNREFUSED'), 'the real code must be in the log');
    assert.ok(joined.includes('10.0.0.5'), 'the real message must be in the log');
    // The path is logged without its query string, which can hold an email.
    assert.equal(joined.includes('a@b.com'), false);
});

test('an error raised for the caller is sent as written', () => {
    const res = fakeRes();
    const validation = new Error('A made-to-measure piece needs a lead time in days');
    validation.status = 400;
    validation.expose = true;
    quietly(() => httpErrors.fail(res, req, validation));
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, 'A made-to-measure piece needs a lead time in days');
    assert.match(res.body.reference, /^ref-/);
});

test('a message that is not marked as the caller\'s is replaced even on a 400', () => {
    const res = fakeRes();
    const err = new Error("Incorrect string value: '\\xD9\\x85' for column 'username'");
    err.status = 400;
    quietly(() => httpErrors.fail(res, req, err));
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, httpErrors.DEFAULT_MESSAGES[400]);
    assert.equal(String(res.body.error).includes('column'), false);
});

test('an upload failure names the limit, not the internals', () => {
    const res = fakeRes();
    const err = new Error('File too large');
    err.code = 'LIMIT_FILE_SIZE';
    quietly(() => httpErrors.failUpload(res, req, err));
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /too large/i);

    const other = fakeRes();
    quietly(() => httpErrors.failUpload(other, req, new Error('ENOSPC: no space left on device')));
    assert.equal(other.statusCode, 500);
    assert.equal(String(other.body.error).includes('ENOSPC'), false);
});

test('a response that has already started is ended, not written twice', () => {
    const res = fakeRes();
    res.headersSent = true;
    quietly(() => httpErrors.fail(res, req, new Error('late failure')));
    assert.equal(res.ended, true);
    assert.equal(res.body, null);
});
