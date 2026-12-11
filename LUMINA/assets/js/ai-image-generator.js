// Prompt cleanup and provider I/O live together so Pollinations can be swapped
// for a server-backed provider later without changing the studio UI.
const MIDJOURNEY_FLAGS = /(?:^|\s)--(?:ar|aspect|v|version|style|quality|q|stylize|s|chaos|seed|no|iw|image-weight|tile|niji|stop|weird|exp|p|repeat|r)(?:\s+[^\s]+)?/gi;
const NOTICE_IMAGE_MIN_BYTES = 25000;

export function sanitizePrompt(prompt) {
    return String(prompt || '').replace(MIDJOURNEY_FLAGS, ' ').replace(/\s+/g, ' ').trim();
}

export function buildUrl(prompt, index = 0) {
    const seed = Math.floor(Date.now() / 1000) + index;
    const params = new URLSearchParams({ width: '768', height: '1024', model: 'flux', nologo: 'true', enhance: 'false', seed: String(seed) });
    return `https://image.pollinations.ai/prompt/${encodeURIComponent(sanitizePrompt(prompt))}?${params.toString()}`;
}

function retryAfterSeconds(response) {
    const retryAfter = Number(response.headers.get('retry-after'));
    if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.ceil(retryAfter);
    for (const name of ['ratelimit-reset', 'x-ratelimit-reset']) {
        const reset = Number(response.headers.get(name));
        if (Number.isFinite(reset) && reset > 0) {
            const seconds = reset > 1e12 ? (reset - Date.now()) / 1000 : reset > 1e9 ? reset - Date.now() / 1000 : reset;
            if (seconds > 0) return Math.ceil(seconds);
        }
    }
    return 45;
}

export async function requestImage(url, fetchImpl = fetch) {
    const response = await fetchImpl(url, { method: 'GET', cache: 'no-store' });
    const remaining = response.headers.get('ratelimit-remaining') || response.headers.get('x-ratelimit-remaining');
    if (response.status === 429 || (remaining !== null && Number(remaining) <= 0)) {
        const error = new Error('The image provider is rate-limiting requests.');
        error.rateLimited = true;
        error.retryAfterSeconds = retryAfterSeconds(response);
        throw error;
    }
    if (!response.ok) throw new Error(`The image provider returned HTTP ${response.status}.`);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) throw new Error('The provider response was not an image.');
    const blob = await response.blob();
    if (blob.size < NOTICE_IMAGE_MIN_BYTES) throw new Error('The provider returned a small notice image instead of a generated design.');
    const objectUrl = URL.createObjectURL(blob);
    try {
        const dimensions = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
            image.onerror = () => reject(new Error('The image response could not be decoded.'));
            image.src = objectUrl;
        });
        if (!dimensions.width || !dimensions.height) throw new Error('The provider returned an empty image.');
        return { objectUrl, blobSize: blob.size, contentType, ...dimensions };
    } catch (error) {
        URL.revokeObjectURL(objectUrl);
        throw error;
    }
}

window.LuminaImageGenerator = { sanitizePrompt, buildUrl, requestImage };
