// Prompt cleanup and provider I/O are isolated so the image backend can be
// switched without changing the studio UI.
(function installLuminaImageGenerator(global) {
    'use strict';

    const MIDJOURNEY_FLAGS = /(?:^|\s)--(?:ar|aspect|v|version|style|quality|q|stylize|s|chaos|seed|no|iw|image-weight|tile|niji|stop|weird|exp|p|repeat|r)(?:\s+[^\s]+)?/gi;
    const NOTICE_IMAGE_MIN_BYTES = 25000;
    const REQUEST_TIMEOUT_MS = 60000;

    function sanitizePrompt(prompt) {
        return String(prompt || '').replace(MIDJOURNEY_FLAGS, ' ').replace(/\s+/g, ' ').trim();
    }

    function buildPollinationsUrl(prompt, index = 0) {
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

    async function withTimeout(work, timeoutMs = REQUEST_TIMEOUT_MS) {
        const controller = new AbortController();
        let objectUrl = null;
        let timeoutId;
        let succeeded = false;
        const timeoutPromise = new Promise((resolve, reject) => {
            timeoutId = setTimeout(() => {
                const error = new Error('Image request timed out after 60 seconds. Please retry.');
                error.retryable = true;
                reject(error);
                controller.abort();
            }, timeoutMs);
        });
        const workPromise = (async () => {
            const result = await work(controller.signal, value => { objectUrl = value; });
            succeeded = true;
            return result;
        })();
        try {
            return await Promise.race([workPromise, timeoutPromise]);
        } catch (error) {
            controller.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            throw error;
        } finally {
            clearTimeout(timeoutId);
            if (!succeeded && objectUrl) URL.revokeObjectURL(objectUrl);
        }
    }

    function decodeBlob(blob, contentType, setObjectUrl) {
        const objectUrl = URL.createObjectURL(blob);
        setObjectUrl(objectUrl);
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => {
                if (!image.naturalWidth || !image.naturalHeight) return reject(new Error('The provider returned an empty image.'));
                resolve({ objectUrl, blobSize: blob.size, contentType, width: image.naturalWidth, height: image.naturalHeight });
            };
            image.onerror = () => reject(new Error('The image response could not be decoded.'));
            image.src = objectUrl;
        });
    }

    async function requestPollinations(url, options = {}) {
        return withTimeout(async (signal, setObjectUrl) => {
            let response;
            try {
                response = await (options.fetchImpl || fetch)(url, { method: 'GET', cache: 'no-store', signal });
            } catch (error) {
                if (error.name !== 'AbortError') error.retryable = true;
                throw error;
            }
            if (signal.aborted) throw new Error('Image request timed out after 60 seconds. Please retry.');
            const remaining = response.headers.get('ratelimit-remaining') || response.headers.get('x-ratelimit-remaining');
            if (response.status === 429 || (remaining !== null && Number(remaining) <= 0)) {
                const error = new Error('The image provider is rate-limiting requests.');
                error.rateLimited = true;
                error.retryAfterSeconds = retryAfterSeconds(response);
                throw error;
            }
            if (!response.ok) {
                const error = new Error(`The image provider returned HTTP ${response.status}.`);
                error.retryable = response.status >= 500;
                throw error;
            }
            const contentType = response.headers.get('content-type') || '';
            if (!contentType.toLowerCase().startsWith('image/')) throw new Error('The provider response was not an image.');
            const blob = await response.blob();
            if (signal.aborted) throw new Error('Image request timed out after 60 seconds. Please retry.');
            if (blob.size < NOTICE_IMAGE_MIN_BYTES) throw new Error('The provider returned a small notice image instead of a generated design.');
            return decodeBlob(blob, contentType, setObjectUrl);
        }, options.timeoutMs || REQUEST_TIMEOUT_MS);
    }



    async function requestImage(prompt, index = 0, options = {}) {
        if (typeof options.requestServer === 'function') {
            try {
                const response = await withTimeout(async (signal, setObjectUrl) => {
                    const result = await options.requestServer(prompt, signal);
                    if (!result || !result.ok) {
                        const error = new Error((result && result.error) || 'Image server unavailable.');
                        error.code = result && result.code;
                        error.status = result && result.status;
                        if (error.code === 'not_configured') error.notConfigured = true;
                        if (error.status >= 500 || error.status === 429 || error.code === 'rate_limited' || error.code === 'upstream_rate_limited' || error.code === 'provider_failed' || error.code === 'provider_unavailable' || !error.status) error.retryable = true;
                        throw error;
                    }
                    const data = result.data || {};
                    const fallback = data.fallback || null;
                    // The studio's own route stores the image and answers with its URL,
                    // so the page shows that instead of decoding bytes here.
                    if (!data.image && data.image_url) {
                        return { url: data.image_url, objectUrl: data.image_url, blobSize: 0, contentType: 'image/jpeg', source: data.provider || 'LUMINA studio', fallback: fallback, model: data.model || null };
                    }
                    const base64 = data.image;
                    if (!base64) throw new Error('The image server returned no image.');
                    const match = /^data:(image\/[^;]+);base64,/.exec(base64);
                    const mime = match ? match[1] : 'image/jpeg';
                    const encoded = match ? base64.slice(match[0].length) : base64;
                    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
                    const blob = new Blob([bytes], { type: mime });
                    if (blob.size < NOTICE_IMAGE_MIN_BYTES) throw new Error('The server returned an incomplete image.');
                    const decoded = await decodeBlob(blob, mime, setObjectUrl);
                    decoded.fallback = fallback;
                    decoded.model = data.model || null;
                    return decoded;
                });
                response.source = 'Cloudflare Workers AI';
                return response;
            } catch (error) {
                if (!error.notConfigured || options.allowFallback !== true) throw error;
                const fallback = await requestPollinations(buildPollinationsUrl(prompt, index), options);
                fallback.source = 'Pollinations fallback (Cloudflare is not configured)';
                return fallback;
            }
        }
        return requestPollinations(buildPollinationsUrl(prompt, index), options);
    }

    global.LuminaImageGenerator = {
        sanitizePrompt,
        buildUrl: buildPollinationsUrl,
        requestImage,
        requestPollinations
    };
})(window);
