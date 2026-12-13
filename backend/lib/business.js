// The rules behind LUMINA for Business that can be decided without a database.
//
// Two things this module is careful about. First, a run does not start until the
// business has approved a sample: approval is a fact somebody recorded, and the batch
// route refuses without it. Second, a size distribution is counts of sizes. It is never
// a list of people with measurements, and this module has no field that could hold one.

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];

// A size distribution is a count per size. Anything that is not a whole count is
// dropped rather than guessed at, and the total has to equal the quantity ordered.
function normaliseSizes(input) {
    const out = {};
    if (!input || typeof input !== 'object') return out;
    for (const size of SIZES) {
        const raw = input[size];
        if (raw === null || raw === undefined || raw === '') continue;
        const n = Number(raw);
        if (Number.isInteger(n) && n > 0) out[size] = n;
    }
    return out;
}

function sizeTotal(sizes) {
    return Object.keys(sizes || {}).reduce((sum, key) => sum + Number(sizes[key] || 0), 0);
}

// The tiers a business proposes: the more units, the lower the unit price. They have to
// climb in quantity and fall in price, otherwise they are not tiers, they are noise.
function cleanTiers(input) {
    if (!Array.isArray(input)) return { tiers: [], error: null };
    const tiers = [];
    for (const raw of input.slice(0, 6)) {
        if (!raw) continue;
        const min = Number(raw.min_quantity);
        const price = Number(raw.unit_price);
        if (!Number.isFinite(min) || min <= 0) return { tiers: [], error: 'Every tier needs a quantity above zero' };
        if (!Number.isFinite(price) || price <= 0) return { tiers: [], error: 'Every tier needs a unit price above zero' };
        tiers.push({ min_quantity: Math.round(min), unit_price: Math.round(price * 100) / 100 });
    }
    tiers.sort((a, b) => a.min_quantity - b.min_quantity);
    for (let i = 1; i < tiers.length; i++) {
        if (tiers[i].min_quantity === tiers[i - 1].min_quantity) {
            return { tiers: [], error: 'Two tiers start at the same quantity' };
        }
        if (tiers[i].unit_price > tiers[i - 1].unit_price) {
            return { tiers: [], error: 'A larger tier cannot cost more per unit than a smaller one' };
        }
    }
    return { tiers, error: null };
}

// The price the tiers give at this quantity: the lowest tier the quantity reaches.
function tierPrice(tiers, quantity) {
    const q = Number(quantity) || 0;
    let price = null;
    for (const tier of tiers || []) {
        if (q >= Number(tier.min_quantity)) price = Number(tier.unit_price);
    }
    return price;
}

// A DATE or DATETIME comes back from the driver as a Date, and String() on that gives
// the weekday rather than the date. One normaliser, used everywhere a date is shown.
function dayText(value) {
    if (!value) return '';
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
}

// Production waits for a sample decision, and only an approval opens it.
function sampleState(sample) {
    if (!sample) return { state: 'none', can_start: false, label: 'No sample requested yet' };
    if (sample.status === 'approved') return { state: 'approved', can_start: true, label: 'Sample approved on ' + dayText(sample.decided_at) };
    if (sample.status === 'changes_requested') return { state: 'changes', can_start: false, label: 'Changes requested: ' + (sample.note || 'no note recorded') };
    return { state: 'waiting', can_start: false, label: 'Waiting for the business to answer' };
}

// A batch is units out of the run. It cannot deliver more than was ordered, and what is
// left is what the numbers say, not what anyone remembers.
function batchState(request, batches) {
    const ordered = Number(request && request.quantity) || 0;
    const delivered = (batches || []).reduce((sum, b) => sum + (Number(b.units) || 0), 0);
    const remaining = Math.max(0, ordered - delivered);
    return {
        ordered,
        delivered,
        remaining,
        complete: ordered > 0 && remaining === 0,
        batches: (batches || []).length
    };
}

// Every unit gets a code built from the request and the batch, so a unit in somebody's
// hands can be traced back to the run it came from without a lookup table of people.
function unitCodes(requestCode, batchNumber, count) {
    const codes = [];
    const n = Number(count) || 0;
    for (let i = 1; i <= n; i++) {
        codes.push(requestCode + '-B' + String(batchNumber).padStart(2, '0') + '-' + String(i).padStart(3, '0'));
    }
    return codes;
}

// What a request still needs before it can be called done.
function requestStage(request, quotation, sample, batches) {
    if (!request) return 'unknown';
    if (!quotation) return 'waiting for a quotation';
    if (quotation.status !== 'accepted') return 'waiting for the business to accept';
    const sampleCheck = sampleState(sample);
    if (!sampleCheck.can_start) return sampleCheck.state === 'changes' ? 'sample changes requested' : 'waiting for sample approval';
    const batch = batchState(request, batches);
    if (batch.complete) return 'delivered';
    if (batch.delivered > 0) return 'delivering';
    return 'ready to produce';
}

module.exports = {
    SIZES,
    dayText,
    normaliseSizes,
    sizeTotal,
    cleanTiers,
    tierPrice,
    sampleState,
    batchState,
    unitCodes,
    requestStage
};
