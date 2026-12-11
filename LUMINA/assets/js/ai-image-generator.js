// Prompt cleanup and Pollinations request construction live together so the
// provider can be swapped without changing the studio UI.
const MIDJOURNEY_FLAGS = /(?:^|\s)--(?:ar|aspect|v|version|style|quality|q|stylize|s|chaos|seed|no|iw|image-weight|tile|niji|stop|weird|exp|p|repeat|r)(?:\s+[^\s]+)?/gi;

export function sanitizePrompt(prompt) {
    return String(prompt || '').replace(MIDJOURNEY_FLAGS, ' ').replace(/\s+/g, ' ').trim();
}

export function buildUrl(prompt, index = 0) {
    const seed = Math.floor(Date.now() / 1000) + index;
    const params = new URLSearchParams({ width: '768', height: '1024', model: 'flux', nologo: 'true', enhance: 'false', seed: String(seed) });
    return `https://image.pollinations.ai/prompt/${encodeURIComponent(sanitizePrompt(prompt))}?${params.toString()}`;
}

export function loadImage(url, imageElement) {
    return new Promise((resolve, reject) => {
        if (!imageElement) return reject(new Error('The image display is unavailable.'));
        imageElement.onload = () => {
            if (!imageElement.naturalWidth || !imageElement.naturalHeight) return reject(new Error('The service returned an empty image.'));
            resolve({ width: imageElement.naturalWidth, height: imageElement.naturalHeight });
        };
        imageElement.onerror = () => reject(new Error('The image service did not return a readable image.'));
        // One actual request per design: no separate probe image that doubles calls.
        imageElement.src = url;
    });
}

window.LuminaImageGenerator = { sanitizePrompt, buildUrl, loadImage };
