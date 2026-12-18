// Two image models behind one route, and the rule that a customer never sees a
// failure because the better model ran out of its daily allowance.
//
// The two models do not share a request shape: flux-1-schnell takes JSON, and the
// flux-2 family only accepts multipart form data. That difference lives here so the
// route does not have to know it.

const MODELS = {
    standard: '@cf/black-forest-labs/flux-1-schnell',
    high: '@cf/black-forest-labs/flux-2-klein-9b'
};

const LABELS = {
    standard: 'Standard',
    high: 'High detail'
};

const QUALITY_VALUES = ['standard', 'high'];

// A choice the deployment cannot serve is not a choice: without credentials there is
// no high-quality path, and asking for one quietly becomes the default.
function normaliseQuality(value, env) {
    const wanted = String(value || '').trim().toLowerCase();
    if (wanted !== 'high') return 'standard';
    return hasCredentials(env) ? 'high' : 'standard';
}

function hasCredentials(env) {
    return !!(env && String(env.CLOUDFLARE_ACCOUNT_ID || '').trim() && String(env.CLOUDFLARE_API_TOKEN || '').trim());
}

function modelFor(quality) {
    return MODELS[quality] || MODELS.standard;
}

function labelFor(quality) {
    return LABELS[quality] || LABELS.standard;
}

function buildRequest(quality, input, env) {
    const chosen = MODELS[quality] ? quality : 'standard';
    const url = 'https://api.cloudflare.com/client/v4/accounts/' + String(env.CLOUDFLARE_ACCOUNT_ID).trim()
        + '/ai/run/' + MODELS[chosen];
    const headers = { Authorization: 'Bearer ' + String(env.CLOUDFLARE_API_TOKEN).trim() };
    const prompt = String(input.prompt || '');
    const width = Number(input.width) || 768;
    const height = Number(input.height) || 1024;
    if (chosen === 'high') {
        // Multipart, because the flux-2 endpoint refuses a JSON body outright.
        const form = new FormData();
        form.append('prompt', prompt);
        form.append('steps', '4');
        form.append('width', String(width));
        form.append('height', String(height));
        return { url, method: 'POST', headers, body: form, model: MODELS.high, quality: chosen };
    }
    return {
        url,
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
        body: JSON.stringify({ prompt: prompt, steps: 4 }),
        model: MODELS.standard,
        quality: chosen
    };
}

// The allowance running out is a 429 whose body names the free tier or the neuron
// quota. Anything else that goes wrong is a real failure and is reported as one.
function isAllowanceRefusal(status, payload) {
    if (Number(status) === 429) return true;
    const text = JSON.stringify(payload || '').toLowerCase();
    if (!text) return false;
    return text.indexOf('resource_exhausted') >= 0
        || text.indexOf('free tier') >= 0
        || text.indexOf('quota') >= 0
        || text.indexOf('neurons') >= 0;
}

// What to do after the first answer. Pure, so the fallback rule can be tested
// without a network: it returns the model actually used, whether that is a fallback,
// and the sentence the studio shows.
function planFallback(quality, outcome) {
    const requested = quality === 'high' ? 'high' : 'standard';
    const failed = !outcome || outcome.ok !== true;
    if (!failed) return { model: MODELS[requested], quality: requested, fellBack: false, note: null };
    if (requested !== 'high') {
        // The standard model is the floor. There is nothing to fall back to, so the
        // failure is the answer rather than a quiet success.
        return { model: MODELS.standard, quality: 'standard', fellBack: false, note: null, failed: true };
    }
    const allowance = isAllowanceRefusal(outcome.status, outcome.payload);
    return {
        model: MODELS.standard,
        quality: 'standard',
        fellBack: true,
        reason: allowance ? 'allowance' : 'error',
        note: allowance
            ? 'High detail was unavailable: its daily allowance is used up, so this image is the standard model.'
            : 'High detail was unavailable, so this image is the standard model.'
    };
}

function readAnswer(payload) {
    const encoded = payload && payload.result && payload.result.image;
    if (!encoded) {
        const first = payload && payload.errors && payload.errors[0];
        throw new Error('The image model did not return an image' + (first && first.message ? ': ' + String(first.message).slice(0, 160) : ''));
    }
    return encoded;
}

module.exports = {
    MODELS,
    LABELS,
    QUALITY_VALUES,
    normaliseQuality,
    hasCredentials,
    modelFor,
    labelFor,
    buildRequest,
    isAllowanceRefusal,
    planFallback,
    readAnswer
};
