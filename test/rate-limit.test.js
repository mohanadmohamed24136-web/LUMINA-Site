const test = require('node:test');
const assert = require('node:assert');
const limit = require('../backend/lib/rate-limit');

test('a window is a slice of the clock, so no counter ever needs resetting', () => {
    // A moment exactly on a window boundary, so the arithmetic is not off by a slice.
    const start = 1888888 * 900 * 1000;
    assert.equal(limit.windowIndex(start, 900), 1888888);
    assert.equal(limit.windowIndex(start + 899000, 900), 1888888);
    assert.equal(limit.windowIndex(start, 900) + 1, limit.windowIndex(start + 900000, 900));
});

test('the tenth attempt in a window is allowed and the eleventh is not', () => {
    const now = 1700000000000;
    assert.equal(limit.decide(10, 10, 900, now).allowed, true);
    assert.equal(limit.decide(11, 10, 900, now).allowed, false);
    assert.equal(limit.decide(11, 10, 900, now).remaining, 0);
});

test('a blocked caller is told how long to wait, and it is the end of the window', () => {
    const windowSeconds = 900;
    const now = 1700000000000;
    const verdict = limit.decide(99, 10, windowSeconds, now);
    assert.ok(verdict.retryAfter >= 1);
    assert.ok(verdict.retryAfter <= windowSeconds);
    // One millisecond before the window turns over, the wait is one second.
    const lastMs = (limit.windowIndex(now, windowSeconds) + 1) * windowSeconds * 1000 - 1;
    assert.equal(limit.decide(99, 10, windowSeconds, lastMs).retryAfter, 1);
});

test('a bucket never carries the address it counts in the clear', () => {
    const bucket = limit.bucketFor('login-account', 'email:someone@example.com', 900, 1700000000000);
    assert.equal(bucket.includes('someone'), false);
    assert.equal(bucket.includes('example.com'), false);
    assert.ok(bucket.length <= 64);
    // The same key in the same window is the same bucket; a new window is not.
    assert.equal(bucket, limit.bucketFor('login-account', 'email:someone@example.com', 900, 1700000000000));
    assert.notEqual(bucket, limit.bucketFor('login-account', 'email:someone@example.com', 900, 1700000900000));
    assert.notEqual(bucket, limit.bucketFor('login-ip', 'email:someone@example.com', 900, 1700000000000));
});

test('an email key is normalised so a capital or a space cannot buy a fresh allowance', () => {
    assert.equal(limit.emailKey(' Someone@Example.COM '), 'email:someone@example.com');
    assert.equal(limit.emailKey(''), null);
    assert.equal(limit.emailKey(undefined), null);
});

test('the address comes from the request, never from a header of the caller\'s choosing', () => {
    const req = {
        ip: '::ffff:41.32.10.7',
        headers: { 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '5.6.7.8' }
    };
    assert.equal(limit.clientIp(req), '41.32.10.7');
    assert.equal(limit.clientIp({ headers: { 'x-forwarded-for': '1.2.3.4' } }), 'unknown');
});

test('a wait is described in the unit a person would use', () => {
    assert.equal(limit.describeWait(30), '30 seconds');
    assert.equal(limit.describeWait(600), '10 minutes');
    assert.equal(limit.describeWait(60), '1 minute');
});
