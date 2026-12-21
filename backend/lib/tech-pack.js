// Reading a design document is a proposal, never a record.
//
// The model that reads best is also the model that invents a measurement table for a
// blank page, so nothing it says is trusted on its own. Every value it reports has to
// appear in the document's own text layer, and a reading that fails that check is
// refused rather than stored. The flag is off until someone turns it on.

const DEFAULT_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
// The sheet travels base64 inside a JSON body and the host refuses a request over
// 4.5 MB, so 3 MB of image (about 4 MB once encoded) is the real ceiling. It was
// 6 MB, which no request could ever have carried.
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
// A vision model that actually received an image spends thousands of prompt tokens on
// it. A text-only model answers in a few dozen. This is necessary but not sufficient:
// a blank page also passes it, which is why the text-layer check exists.
const IMAGE_TOKEN_FLOOR = 1000;

const REFUSAL = /(cannot|can't|can not|unable to|not able to)\s+(?:directly\s+)?(see|view|read|access)|no image (is )?(present|provided|attached)|(don't|do not) have (the )?(ability|capability) to (?:directly\s+)?(see|view|access)/i;

// On unless the deployment says off. The refusal path is the safety, not the flag:
// a reading that cannot be checked against the document is refused whatever the flag
// says, so leaving the feature on does not lower the guard.
function readingEnabled(env) {
    return String((env && env.TECH_PACK_READING) || '').trim().toLowerCase() === 'on';
}

// Two inputs, two rules. A document has a text layer to check against. A picture
// generated in the studio has no text layer, so nothing numeric from it can be a
// measurement: attributes are read, numbers are refused.
function modeOf(body) {
    return String((body && body.mode) || '').trim().toLowerCase() === 'design' ? 'design' : 'document';
}

function modelFor(env) {
    const chosen = String((env && env.TECH_PACK_MODEL) || '').trim();
    return chosen || DEFAULT_MODEL;
}

function stripDataUri(value) {
    const text = String(value || '').trim();
    const match = /^data:([a-z0-9.+/-]+);base64,(.*)$/i.exec(text);
    if (match) return { mime: match[1].toLowerCase(), base64: match[2] };
    return { mime: 'image/png', base64: text };
}

function validateRequest(body) {
    const errors = [];
    const image = stripDataUri(body && body.image);
    if (!image.base64) errors.push('An image of the document is required.');
    const bytes = image.base64 ? Math.floor(image.base64.length * 3 / 4) : 0;
    if (bytes > MAX_IMAGE_BYTES) errors.push('That image is too large to read.');
    // The text layer is the ground truth the reading is checked against. Without it
    // there is nothing to check, so the request is refused rather than trusted.
    const mode = modeOf(body);
    const documentText = String((body && (body.document_text || body.documentText)) || '').trim();
    if (mode === 'document' && !documentText) errors.push('The document text is required: it is what the reading is checked against.');
    const fields = Array.isArray(body && body.fields)
        ? body.fields.map(function (f) { return String(f || '').trim(); }).filter(Boolean)
        : [];
    return { image: image.base64, mime: image.mime, bytes: bytes, documentText: documentText, fields: fields, mode: mode, errors: errors };
}

function buildRequest(input, env) {
    const url = 'https://api.cloudflare.com/client/v4/accounts/' + String(env.CLOUDFLARE_ACCOUNT_ID).trim()
        + '/ai/run/' + modelFor(env);
    const prompt = 'Read this garment document. Return one line per value, in the form "label: value unit".'
        + ' Copy the text exactly as printed. If a value is not printed on the document, write "not printed" for it.'
        + ' Do not calculate, infer or complete anything.'
        + (input.fields.length ? ' The values needed are: ' + input.fields.join(', ') + '.' : '');
    return {
        url: url,
        method: 'POST',
        headers: {
            Authorization: 'Bearer ' + String(env.CLOUDFLARE_API_TOKEN).trim(),
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ prompt: prompt, image: Array.from(Buffer.from(input.image, 'base64')), max_tokens: 700 }),
        model: modelFor(env)
    };
}

function answerText(payload) {
    const result = (payload && payload.result) || {};
    if (typeof result.response === 'string') return result.response;
    const choice = (result.choices || [])[0];
    return (choice && typeof choice.text === 'string') ? choice.text : '';
}

function promptTokens(payload) {
    const usage = ((payload && payload.result) || {}).usage || {};
    const value = Number(usage.prompt_tokens);
    return Number.isFinite(value) ? value : null;
}

function sawImage(payload) {
    const tokens = promptTokens(payload);
    return tokens !== null && tokens >= IMAGE_TOKEN_FLOOR;
}

function normalise(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9. ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// One line per value. The label is what the document calls it, the value is what was
// printed, and a line without a unit is kept but flagged: it cannot be checked.
function parseRows(text) {
    const rows = [];
    const lines = String(text || '').split(/\n+/);
    for (const line of lines) {
        const cleaned = line.replace(/^[\s*\-•>#]+/, '').replace(/\*\*/g, '').trim();
        if (!cleaned) continue;
        const match = /^([A-Za-z][A-Za-z0-9 /&'()-]{1,60}?)\s*[:\-–]\s*(.+)$/.exec(cleaned);
        if (!match) continue;
        const label = match[1].trim();
        const value = match[2].trim();
        if (!/\d/.test(value)) continue;
        const unitMatch = /(\d+(?:\.\d+)?)\s*(cm|mm|in|inch|inches|gsm|pieces?|pcs?|%)\b/i.exec(value);
        // A value can be a code rather than a quantity. Pulling the first digits out of
        // "LM-TS-014" gave -14, which is not a number anybody would recognise, so a
        // number with a letter touching it keeps the string it was printed as.
        const numberMatch = /-?\d+(?:\.\d+)?/.exec(value);
        const touching = numberMatch
            ? [value.charAt(numberMatch.index - 1), value.charAt(numberMatch.index + numberMatch[0].length)]
            : [];
        const isCode = Boolean(numberMatch) && touching.some((ch) => /[A-Za-z]/.test(ch || ''));
        rows.push({
            label: label,
            value: unitMatch ? Number(unitMatch[1]) : (isCode ? value : Number((numberMatch || [])[0])),
            unit: unitMatch ? unitMatch[2].toLowerCase() : null,
            printed: value
        });
    }
    return rows;
}

// The check that makes the reading worth storing: the document's own text has to
// contain the label and the printed value next to it. A value the document does not
// contain is refused, however confident the model sounded.
function crossCheck(rows, documentText) {
    const haystack = normalise(documentText);
    const accepted = [];
    const refused = [];
    for (const row of rows) {
        const label = normalise(row.label);
        const printed = normalise(row.printed);
        const labelAt = label ? haystack.indexOf(label) : -1;
        let found = false;
        if (labelAt >= 0) {
            const window = haystack.slice(labelAt, labelAt + label.length + 60);
            found = window.indexOf(printed) >= 0;
        }
        if (found) accepted.push(row);
        else refused.push({ label: row.label, printed: row.printed, reason: 'not-in-document' });
    }
    return { accepted: accepted, refused: refused };
}

// The single decision the route makes. Anything other than a clean, fully checked
// reading is a refusal with a reason the page can print.
// A design image: what the garment is and what is visibly on it, and nothing that
// looks like a number. A generated picture is not a measurement instrument, so a
// measurement read from one is refused with that reason rather than shown as a value.
function assessDesign(payload) {
    if (!payload || typeof payload !== 'object' || Object.keys((payload.result || {})).length === 0) {
        return { accepted: false, reason: 'model-returned-nothing', rows: [], refused: [], attributes: [] };
    }
    if (!sawImage(payload)) {
        return { accepted: false, reason: 'model-did-not-see-image', rows: [], refused: [], attributes: [] };
    }
    const text = answerText(payload);
    if (!text || REFUSAL.test(text)) {
        return { accepted: false, reason: 'model-refused', rows: [], refused: [], attributes: [], text: text };
    }
    const numeric = parseRows(text);
    if (numeric.length) {
        return {
            accepted: false,
            reason: 'measurement-from-image',
            rows: [],
            refused: numeric.map((row) => ({ label: row.label, printed: row.printed, reason: 'a design image cannot give a measurement' })),
            attributes: designAttributes(text),
            text: text
        };
    }
    const attributes = designAttributes(text);
    if (!attributes.length) {
        return { accepted: false, reason: 'nothing-parsed', rows: [], refused: [], attributes: [], text: text };
    }
    return { accepted: true, reason: 'attributes-only', rows: [], refused: [], attributes: attributes, text: text };
}

// The lines of a design reading that describe the garment rather than measure it.
function designAttributes(text) {
    const out = [];
    for (const line of String(text || '').split(/\n+/)) {
        const cleaned = line.replace(/^[\s*\-•>#]+/, '').replace(/\*\*/g, '').trim();
        if (!cleaned || cleaned.length < 4) continue;
        const match = /^([A-Za-z][A-Za-z0-9 /&'()-]{1,60}?)\s*[:\-–]\s*(.+)$/.exec(cleaned);
        if (match && !/\d/.test(match[2])) out.push({ label: match[1].trim(), value: match[2].trim() });
        else if (!match && !/\d/.test(cleaned)) out.push({ label: 'Observation', value: cleaned });
    }
    return out.slice(0, 24);
}

function assess(payload, input) {
    if (input && input.mode === 'design') return assessDesign(payload);
    if (!payload || typeof payload !== 'object' || Object.keys((payload.result || {})).length === 0) {
        return { accepted: false, reason: 'model-returned-nothing', rows: [], refused: [] };
    }
    if (!sawImage(payload)) {
        return { accepted: false, reason: 'model-did-not-see-image', rows: [], refused: [] };
    }
    const text = answerText(payload);
    if (!text || REFUSAL.test(text)) {
        return { accepted: false, reason: 'model-refused', rows: [], refused: [], text: text };
    }
    const rows = parseRows(text);
    if (!rows.length) {
        return { accepted: false, reason: 'nothing-parsed', rows: [], refused: [], text: text };
    }
    const checked = crossCheck(rows, input.documentText);
    if (checked.refused.length) {
        // One unchecked value is enough: a reading is a whole document or it is nothing.
        return { accepted: false, reason: 'not-in-document', rows: checked.accepted, refused: checked.refused, text: text };
    }
    return { accepted: true, reason: 'checked-against-document', rows: checked.accepted, refused: [], text: text };
}

module.exports = {
    DEFAULT_MODEL,
    modeOf,
    assessDesign,
    designAttributes,
    MAX_IMAGE_BYTES,
    IMAGE_TOKEN_FLOOR,
    readingEnabled,
    modelFor,
    validateRequest,
    buildRequest,
    answerText,
    promptTokens,
    sawImage,
    parseRows,
    crossCheck,
    assess
};
