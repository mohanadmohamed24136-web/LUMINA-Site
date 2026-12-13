// The fabric library: the materials LUMINA can actually cut from, with the price
// somebody saw and the day they saw it.
//
// Two rules shape this module. A price is never invented: a material either carries
// a number with its unit and the date it was seen, or it is stored as quote-only and
// shows no number at all. And availability is its own state, so an admin can say
// "low" or "out" without touching the price that was recorded.
//
// Pure rules only: tables and HTTP routes live in routes/materials.js.

const CATEGORIES = ['knit', 'woven', 'denim', 'lining', 'trim', 'other'];

// Available is the normal state. Sourcing means we are looking for a supplier.
const AVAILABILITY = ['available', 'low', 'out', 'sourcing'];

const AVAILABILITY_LABELS = {
    available: 'Available',
    low: 'Low stock',
    out: 'Out of stock',
    sourcing: 'Sourcing'
};

const PRICE_UNITS = ['per_metre', 'per_kg'];

const UNIT_LABELS = {
    per_metre: 'per metre',
    per_kg: 'per kg'
};

// The garments the site already knows about, so a material is offered only where it
// can be used.
const GARMENTS = ['tshirt', 'shirt', 'trousers', 'dress'];

// Seeded from the researched Egyptian fabric prices relayed on 13 Dec 2026. Only
// what the research actually stated is filled in: name, supplier, price, unit, the
// day it was seen and the minimum order. Composition, weight, colours and care were
// not in the source, so they stay empty rather than being guessed, and the admin
// fills them in as the workshop confirms them.
const SEED = [
    { name: 'Cotton lycra single', category: 'knit', supplier: 'Texly', price_amount: 142.7, price_unit: 'per_metre', minimum_order: '25 kg roll', suitable_garments: ['tshirt', 'dress'] },
    { name: 'Light interlock', category: 'knit', supplier: 'Texly', price_amount: 151.4, price_unit: 'per_metre', minimum_order: '25 kg roll', suitable_garments: ['tshirt', 'dress'] },
    { name: 'Interlock with cotton back', category: 'knit', supplier: 'Texly', price_amount: 241.7, price_unit: 'per_metre', minimum_order: '25 kg roll', suitable_garments: ['tshirt'] },
    { name: 'Cotton pika', category: 'knit', supplier: 'Texly', price_amount: 215.0, price_unit: 'per_metre', minimum_order: '25 kg roll', suitable_garments: ['tshirt'] },
    { name: 'French terry', category: 'knit', supplier: 'Texly', price_amount: 260.0, price_unit: 'per_metre', minimum_order: '25 kg roll', suitable_garments: ['tshirt'] }
];

const SEED_SEEN_ON = '2026-12-13';
const SEED_SOURCE = 'Researched Egyptian fabric prices, relayed 13 Dec 2026';

function cleanText(value, max) {
    const text = value === undefined || value === null ? '' : String(value).trim();
    return text.slice(0, max);
}

function normaliseGarments(value) {
    const list = Array.isArray(value) ? value : String(value || '').split(',');
    const cleaned = [];
    for (const entry of list) {
        const key = String(entry || '').trim().toLowerCase();
        if (!key) continue;
        if (!GARMENTS.includes(key)) continue;
        if (!cleaned.includes(key)) cleaned.push(key);
    }
    return cleaned;
}

function normaliseColours(value) {
    const list = Array.isArray(value) ? value : String(value || '').split(',');
    const cleaned = [];
    for (const entry of list) {
        const colour = String(entry || '').trim().slice(0, 40);
        if (colour && !cleaned.includes(colour)) cleaned.push(colour);
    }
    return cleaned;
}

// A material is either priced or quote-only. A quote-only material must not carry a
// number, because a number nobody confirmed is worse than an honest blank.
function validateMaterial(input) {
    const body = input || {};
    const errors = [];
    const name = cleanText(body.name, 160);
    if (name.length < 2) errors.push('A material needs a name.');

    const category = String(body.category || '').toLowerCase();
    if (!CATEGORIES.includes(category)) errors.push('Choose a category: ' + CATEGORIES.join(', ') + '.');

    const availability = String(body.availability || 'available').toLowerCase();
    if (!AVAILABILITY.includes(availability)) errors.push('Availability must be one of ' + AVAILABILITY.join(', ') + '.');

    const quoteOnly = body.quote_only === true || body.quote_only === 'true' || body.quote_only === 1 || body.quote_only === '1';
    let priceAmount = null;
    let priceUnit = null;
    if (!quoteOnly) {
        const raw = body.price_amount === '' || body.price_amount === undefined || body.price_amount === null ? NaN : Number(body.price_amount);
        if (!Number.isFinite(raw) || raw < 0) {
            errors.push('Enter the price you saw, or mark the material quote-only.');
        } else {
            priceAmount = Math.round(raw * 100) / 100;
        }
        priceUnit = String(body.price_unit || '').toLowerCase();
        if (!PRICE_UNITS.includes(priceUnit)) errors.push('Say what the price is for: ' + PRICE_UNITS.map((u) => UNIT_LABELS[u]).join(' or ') + '.');
        const seen = cleanText(body.price_seen_on, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(seen)) errors.push('A price needs the date it was seen (YYYY-MM-DD).');
    }

    const gsmRaw = body.gsm === '' || body.gsm === undefined || body.gsm === null ? null : Number(body.gsm);
    if (gsmRaw !== null && (!Number.isFinite(gsmRaw) || gsmRaw <= 0 || gsmRaw > 2000)) errors.push('Weight in gsm must be a number between 1 and 2000.');

    return {
        ok: errors.length === 0,
        errors: errors,
        values: {
            name: name,
            category: category,
            composition: cleanText(body.composition, 240) || null,
            gsm: gsmRaw === null ? null : Math.round(gsmRaw),
            colours: normaliseColours(body.colours),
            supplier: cleanText(body.supplier, 160) || null,
            quote_only: quoteOnly ? 1 : 0,
            price_amount: priceAmount,
            price_unit: priceUnit,
            price_seen_on: quoteOnly ? null : cleanText(body.price_seen_on, 10),
            price_source: cleanText(body.price_source, 240) || null,
            minimum_order: cleanText(body.minimum_order, 120) || null,
            availability: availability,
            suitable_garments: normaliseGarments(body.suitable_garments),
            care_notes: cleanText(body.care_notes, 400) || null,
            notes: cleanText(body.notes, 600) || null
        }
    };
}

// "EGP 142.70 per metre", or the honest blank.
function priceLabel(row) {
    if (!row) return '';
    if (Number(row.quote_only) === 1 || row.price_amount === null || row.price_amount === undefined) return 'Quote only';
    const amount = Number(row.price_amount);
    const currency = row.price_currency || 'EGP';
    const unit = UNIT_LABELS[row.price_unit] || '';
    return currency + ' ' + amount.toFixed(2) + (unit ? ' ' + unit : '');
}

function availabilityLabel(state) {
    return AVAILABILITY_LABELS[state] || String(state || '');
}

// A material suits a garment when the garment is on its list. A material with no list
// is offered for nothing: guessing where it can be used is how the wrong fabric ends
// up on a specification.
function suitsGarment(row, garment) {
    if (!row) return false;
    const list = normaliseGarments(row.suitable_garments);
    return list.includes(String(garment || '').toLowerCase());
}

function seedRows() {
    return SEED.map((row) => ({
        name: row.name,
        category: row.category,
        composition: null,
        gsm: null,
        colours: [],
        supplier: row.supplier,
        quote_only: 0,
        price_amount: row.price_amount,
        price_unit: row.price_unit,
        price_seen_on: SEED_SEEN_ON,
        price_source: SEED_SOURCE,
        minimum_order: row.minimum_order,
        availability: 'available',
        suitable_garments: row.suitable_garments,
        care_notes: null,
        notes: 'Composition, weight and colours not recorded in the source; confirm with the supplier.'
    }));
}

module.exports = {
    CATEGORIES,
    AVAILABILITY,
    AVAILABILITY_LABELS,
    PRICE_UNITS,
    UNIT_LABELS,
    GARMENTS,
    SEED_SEEN_ON,
    SEED_SOURCE,
    validateMaterial,
    normaliseGarments,
    normaliseColours,
    priceLabel,
    availabilityLabel,
    suitsGarment,
    seedRows
};
