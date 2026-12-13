// Supplier rules, kept apart from the routes so they can be read and tested without a
// database. A supplier is a firm: a name, a way to reach it, a catalogue, what it has
// quoted over time, and what working with it has actually been like.

const RELIABILITY = ['untested', 'reliable', 'watch', 'avoid'];

const RELIABILITY_LABELS = {
    untested: 'Not yet used',
    reliable: 'Reliable',
    watch: 'Watch: something went wrong',
    avoid: 'Do not use'
};

const PRICE_UNITS = ['per_metre', 'per_kg', 'per_piece'];

function cleanSupplier(body, partial) {
    const input = body || {};
    const name = String(input.name || '').trim().slice(0, 160);
    const reliability = String(input.reliability || 'untested').trim().toLowerCase();
    const errors = [];
    if (!partial && name.length < 2) errors.push('A supplier needs a name.');
    if (!RELIABILITY.includes(reliability)) errors.push('Unknown reliability state.');
    const url = input.catalogue_url ? String(input.catalogue_url).trim() : '';
    if (url && !/^https?:\/\//i.test(url)) errors.push('The catalogue link must start with http:// or https://');
    return {
        name: name,
        contact_name: input.contact_name ? String(input.contact_name).trim().slice(0, 160) : null,
        phone: input.phone ? String(input.phone).trim().slice(0, 120) : null,
        email: input.email ? String(input.email).trim().slice(0, 200) : null,
        catalogue_url: url || null,
        address: input.address ? String(input.address).trim().slice(0, 500) : null,
        reliability: reliability,
        reliability_note: input.reliability_note ? String(input.reliability_note).trim().slice(0, 900) : null,
        notes: input.notes ? String(input.notes).trim().slice(0, 2000) : null,
        errors: errors
    };
}

// A price is a fact with a day and a source attached, or it is not recorded at all.
function cleanPrice(body) {
    const input = body || {};
    const amount = Number(input.price_amount);
    const unit = String(input.price_unit || '').trim();
    const seen = input.seen_on ? String(input.seen_on).slice(0, 10) : null;
    const source = input.source ? String(input.source).trim().slice(0, 500) : null;
    const errors = [];
    if (!Number.isFinite(amount) || amount <= 0) errors.push('A price needs an amount above zero.');
    if (!PRICE_UNITS.includes(unit)) errors.push('Say whether the price is per metre, per kilogram or per piece.');
    if (!seen || !/^\d{4}-\d{2}-\d{2}$/.test(seen)) errors.push('Say the day the price was seen, as a date.');
    if (!source) errors.push('Say where the price came from: a page, a call, a quote.');
    return {
        price_amount: Number.isFinite(amount) ? amount : null,
        price_unit: PRICE_UNITS.includes(unit) ? unit : null,
        seen_on: seen,
        source: source,
        currency: String(input.currency || 'EGP').slice(0, 8),
        note: input.note ? String(input.note).trim().slice(0, 500) : null,
        errors: errors
    };
}

module.exports = { RELIABILITY, RELIABILITY_LABELS, PRICE_UNITS, cleanSupplier, cleanPrice };
