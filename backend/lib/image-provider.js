// One place that knows how to ask a model for an image.
//
// The studio page never talks to a provider. It posts a prompt to our own API, and
// this module decides which provider that becomes, so a model can be swapped by
// changing configuration rather than a page. Keys live in the server's environment
// and are never sent to the browser: a provider that needs one gets it here.

const PROVIDERS = {
    pollinations: {
        label: 'Pollinations',
        needsKey: false,
        buildUrl(input) {
            const params = new URLSearchParams({
                width: String(input.width),
                height: String(input.height),
                model: input.model || 'flux',
                nologo: 'true',
                enhance: 'false',
                seed: String(input.seed)
            });
            return 'https://image.pollinations.ai/prompt/' + encodeURIComponent(input.prompt) + '?' + params.toString();
        },
        headers() { return {}; }
    }
};

const DEFAULT_PROVIDER = 'pollinations';
const DEFAULT_DAILY_LIMIT = 10;
const MAX_PROMPT = 600;
const MIN_PROMPT = 3;
const SIZES = { width: [256, 1024], height: [256, 1400] };

// Midjourney-style flags are not a prompt: they are instructions to a different
// product, and they were being sent through as text.
const FLAGS = /(?:^|\s)--(?:ar|aspect|v|version|style|quality|q|stylize|s|chaos|seed|no|iw|image-weight|tile|niji|stop|weird|exp|p|repeat|r)(?:\s+[^\s]+)?/gi;

function cleanPrompt(value) {
    return String(value || '').replace(FLAGS, ' ').replace(/\s+/g, ' ').trim();
}

function providerName(env) {
    const wanted = String((env && env.IMAGE_PROVIDER) || DEFAULT_PROVIDER).trim().toLowerCase();
    return PROVIDERS[wanted] ? wanted : DEFAULT_PROVIDER;
}

function provider(env) {
    return PROVIDERS[providerName(env)];
}

// What one image costs us, in the currency the studio reports. A free provider is
// zero, and the record says so rather than leaving the column blank.
function costPerImage(env) {
    const raw = Number(env && env.IMAGE_COST_PER_IMAGE_EGP);
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) / 100 : 0;
}

function dailyLimit(env) {
    const raw = Number(env && env.AI_DAILY_LIMIT);
    return Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_DAILY_LIMIT;
}

function validate(body) {
    const prompt = cleanPrompt(body && body.prompt);
    const errors = [];
    if (prompt.length < MIN_PROMPT) errors.push('Write what you want to see, at least a few words.');
    if (prompt.length > MAX_PROMPT) errors.push('That prompt is too long: keep it under ' + MAX_PROMPT + ' characters.');
    const width = Number((body && body.width) || 768);
    const height = Number((body && body.height) || 1024);
    if (!Number.isInteger(width) || width < SIZES.width[0] || width > SIZES.width[1]) errors.push('Width must be a whole number between 256 and 1024.');
    if (!Number.isInteger(height) || height < SIZES.height[0] || height > SIZES.height[1]) errors.push('Height must be a whole number between 256 and 1400.');
    // The key is what makes a second press the same request instead of a second image.
    let requestKey = String((body && body.request_key) || '').trim();
    if (!requestKey) errors.push('A request key is required, so a double press cannot become two images.');
    else if (!/^[A-Za-z0-9_-]{8,80}$/.test(requestKey)) errors.push('That request key is not valid.');
    return { prompt, width, height, requestKey, errors };
}

// The sentence the studio shows while a request is in flight, and what it says when
// the day's allowance is gone.
function limitMessage(limit) {
    return 'You have used all ' + limit + ' generations for today. The allowance resets at midnight.';
}

module.exports = {
    PROVIDERS,
    DEFAULT_PROVIDER,
    DEFAULT_DAILY_LIMIT,
    MAX_PROMPT,
    cleanPrompt,
    providerName,
    provider,
    costPerImage,
    dailyLimit,
    validate,
    limitMessage
};
