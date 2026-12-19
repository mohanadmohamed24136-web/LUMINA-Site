// The cron secret: closed when it is not configured, closed when it does not match.
const test = require('node:test');
const assert = require('node:assert');
const cronAuth = require('../backend/lib/cron-auth');

function req(headers) {
    return { get: (name) => headers[String(name).toLowerCase()] || null };
}

test('the header is read from x-cron-secret', () => {
    assert.equal(cronAuth.presented(req({ 'x-cron-secret': 'abc' })), 'abc');
});

test('the header is read from a bearer token, which is what Vercel sends', () => {
    assert.equal(cronAuth.presented(req({ authorization: 'Bearer abc' })), 'abc');
    assert.equal(cronAuth.presented(req({ authorization: 'bearer  abc ' })), 'abc');
});

test('no header is an empty string, never undefined', () => {
    assert.equal(cronAuth.presented(req({})), '');
});

test('a matching secret matches, a different one does not', () => {
    assert.equal(cronAuth.matches('abc123', 'abc123'), true);
    assert.equal(cronAuth.matches('abc123', 'abc124'), false);
    assert.equal(cronAuth.matches('abc', 'abc123'), false);
});

test('an empty secret on either side never matches', () => {
    assert.equal(cronAuth.matches('', ''), false);
    assert.equal(cronAuth.matches('abc', ''), false);
    assert.equal(cronAuth.matches('', 'abc'), false);
});
