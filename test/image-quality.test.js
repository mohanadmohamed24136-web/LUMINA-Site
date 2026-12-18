const test = require('node:test');
const assert = require('node:assert');
const quality = require('../backend/lib/image-quality');

const env = { CLOUDFLARE_ACCOUNT_ID: 'acc-1', CLOUDFLARE_API_TOKEN: 'tok-1' };

test('the studio defaults to the standard model, and only an explicit ask picks the better one', () => {
    assert.equal(quality.normaliseQuality(undefined, env), 'standard');
    assert.equal(quality.normaliseQuality('standard', env), 'standard');
    assert.equal(quality.normaliseQuality('HIGH', env), 'high');
    assert.equal(quality.normaliseQuality('ultra', env), 'standard');
});

test('a deployment without Cloudflare credentials cannot offer high detail', () => {
    assert.equal(quality.normaliseQuality('high', {}), 'standard');
    assert.equal(quality.modelFor('high'), '@cf/black-forest-labs/flux-2-klein-9b');
    assert.equal(quality.modelFor('standard'), '@cf/black-forest-labs/flux-1-schnell');
});

test('the two models do not share a request shape, and the key never travels in the URL', () => {
    const standard = quality.buildRequest('standard', { prompt: 'a linen shirt', width: 768, height: 1024 }, env);
    assert.equal(standard.headers['Content-Type'], 'application/json');
    assert.equal(JSON.parse(standard.body).prompt, 'a linen shirt');
    assert.ok(standard.url.indexOf('flux-1-schnell') > 0);
    assert.equal(standard.url.indexOf('tok-1'), -1);

    const high = quality.buildRequest('high', { prompt: 'a linen shirt', width: 768, height: 1024 }, env);
    assert.ok(high.body instanceof FormData);
    assert.equal(high.headers['Content-Type'], undefined);
    assert.equal(high.body.get('prompt'), 'a linen shirt');
    assert.ok(high.url.indexOf('flux-2-klein-9b') > 0);
    assert.equal(high.url.indexOf('tok-1'), -1);
});

test('a used-up allowance is told apart from a real failure', () => {
    assert.equal(quality.isAllowanceRefusal(429, {}), true);
    assert.equal(quality.isAllowanceRefusal(500, { errors: [{ message: 'AiError: quota exceeded for metric' }] }), true);
    assert.equal(quality.isAllowanceRefusal(400, { errors: [{ message: 'Bad input: prompt is required' }] }), false);
});

test('high detail falls back to the standard model and says so', () => {
    const allowance = quality.planFallback('high', { ok: false, status: 429, payload: {} });
    assert.equal(allowance.fellBack, true);
    assert.equal(allowance.model, '@cf/black-forest-labs/flux-1-schnell');
    assert.equal(allowance.reason, 'allowance');
    assert.match(allowance.note, /allowance is used up/);

    const broken = quality.planFallback('high', { ok: false, status: 502, payload: {} });
    assert.equal(broken.fellBack, true);
    assert.equal(broken.reason, 'error');
    assert.match(broken.note, /standard model/);

    const fine = quality.planFallback('high', { ok: true, status: 200, buffer: Buffer.from('x') });
    assert.equal(fine.fellBack, false);
    assert.equal(fine.note, null);
});

test('the standard model has nothing to fall back to, so a failure stays a failure', () => {
    const plan = quality.planFallback('standard', { ok: false, status: 429, payload: {} });
    assert.equal(plan.fellBack, false);
    assert.equal(plan.failed, true);
    assert.equal(plan.note, null);
});
