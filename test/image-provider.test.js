const test = require('node:test');
const assert = require('node:assert');
const provider = require('../backend/lib/image-provider');

test('the provider is chosen by configuration, and a wrong name falls back safely', () => {
    assert.equal(provider.providerName({}), 'pollinations');
    assert.equal(provider.providerName({ IMAGE_PROVIDER: 'pollinations' }), 'pollinations');
    assert.equal(provider.providerName({ IMAGE_PROVIDER: 'some-other-model' }), 'pollinations');
});

test('a prompt is cleaned of flags that belong to another product', () => {
    assert.equal(provider.cleanPrompt('linen shirt --ar 3:2 --v 6 --stylize 200'), 'linen shirt');
    assert.equal(provider.cleanPrompt('  two   spaces  '), 'two spaces');
});

test('a request needs a prompt, sane dimensions and a request key', () => {
    const empty = provider.validate({});
    assert.ok(empty.errors.length >= 2);
    const bad = provider.validate({ prompt: 'a linen shirt', width: 5000, height: 100, request_key: 'x' });
    assert.equal(bad.errors.length, 3);
    const ok = provider.validate({ prompt: 'a linen shirt with a wide collar', width: 768, height: 1024, request_key: 'abc12345' });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.requestKey, 'abc12345');
});

test('the same request key twice is the same request, so the key has to be a token', () => {
    assert.match(provider.validate({ prompt: 'a linen shirt here', request_key: 'abc 123' }).errors[0], /not valid/);
    assert.match(provider.validate({ prompt: 'a linen shirt here' }).errors[0], /request key is required/);
});

test('a free provider costs nothing, and a priced one costs what it says', () => {
    assert.equal(provider.costPerImage({}), 0);
    assert.equal(provider.costPerImage({ IMAGE_COST_PER_IMAGE_EGP: '2.5' }), 2.5);
    assert.equal(provider.costPerImage({ IMAGE_COST_PER_IMAGE_EGP: 'not a number' }), 0);
});

test('the daily limit has a default and refuses nonsense', () => {
    assert.equal(provider.dailyLimit({}), provider.DEFAULT_DAILY_LIMIT);
    assert.equal(provider.dailyLimit({ AI_DAILY_LIMIT: '25' }), 25);
    assert.equal(provider.dailyLimit({ AI_DAILY_LIMIT: '0' }), provider.DEFAULT_DAILY_LIMIT);
    assert.match(provider.limitMessage(10), /10/);
});

test('Cloudflare is chosen when its credentials are in the deployment', () => {
    const env = { CLOUDFLARE_ACCOUNT_ID: 'acc-1', CLOUDFLARE_API_TOKEN: 'tok-1' };
    assert.equal(provider.providerName(env), 'cloudflare');
    // An explicit choice that has no credentials is not honoured; the configured one is.
    assert.equal(provider.providerName({ IMAGE_PROVIDER: 'cloudflare' }), 'pollinations');
    assert.equal(provider.providerName(Object.assign({ IMAGE_PROVIDER: 'pollinations' }, env)), 'pollinations');
});

test('the Cloudflare request carries the key in a header, never in a URL', () => {
    const env = { CLOUDFLARE_ACCOUNT_ID: 'acc-1', CLOUDFLARE_API_TOKEN: 'tok-1' };
    const request = provider.provider(env).buildRequest({ prompt: 'a linen shirt', width: 768, height: 1024, seed: 1 }, env);
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.Authorization, 'Bearer tok-1');
    assert.ok(request.url.indexOf('acc-1') >= 0);
    assert.ok(request.url.indexOf('tok-1') === -1);
    assert.equal(JSON.parse(request.body).prompt, 'a linen shirt');
});

test('a Cloudflare answer without an image says why instead of looking successful', () => {
    const env = { CLOUDFLARE_ACCOUNT_ID: 'acc-1', CLOUDFLARE_API_TOKEN: 'tok-1' };
    const parsed = provider.provider(env).parse({ result: { image: 'AAAA' } });
    assert.equal(parsed.base64, 'AAAA');
    assert.throws(() => provider.provider(env).parse({ errors: [{ message: 'Authentication error' }] }), /Authentication error/);
});
