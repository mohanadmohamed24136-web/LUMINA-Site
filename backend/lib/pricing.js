// The pricing engine: what a made-to-measure piece costs, from inputs somebody
// actually recorded, with every assumption named.
//
// Three rules:
//  - Nothing is computed from a material marked quote only. If a required input is
//    missing, the answer is "price on request" and the reason, never a number.
//  - The cost breakdown (fabric, sewing, printing, delivery, margin) is internal. The
//    customer sees four lines that add up to their total: design and preparation,
//    materials, making, delivery.
//  - The margin is a share of the cost, and it is spread across the customer's lines
//    proportionally so the lines add to the total exactly. The internal record keeps
//    the cost and the margin separately, so an estimate can be compared with what
//    the work actually cost later.
//
// Pure rules only: the table and the routes live in routes/pricing.js.

// Sewing is quoted by quantity. The researched figures are ranges, so the tier keeps
// the range and the estimate uses its midpoint, which is recorded alongside.
const SEWING_TIERS = [
    { upTo: 1, min: 50, max: 75, label: 'single piece' },
    { upTo: 100, min: 35, max: 55, label: 'up to 100 pieces' },
    { upTo: Infinity, min: 25, max: 45, label: '500 pieces and above' }
];

const PRINTING = {
    none: { min: 0, max: 0, label: 'No printing' },
    screen: { min: 5, max: 12, label: 'Screen print' },
    dtf: { min: 15, max: 25, label: 'DTF print' }
};

const PLATFORM_MARGIN_RATE = 0.2;

// The four lines a customer reads. The internal cost keys are separate on purpose.
const CUSTOMER_LINES = [
    { key: 'design', label_en: 'Design and preparation', label_ar: 'التصميم والتحضير' },
    { key: 'materials', label_en: 'Materials', label_ar: 'الخامات' },
    { key: 'making', label_en: 'Making', label_ar: 'التصنيع' },
    { key: 'delivery', label_en: 'Delivery', label_ar: 'التوصيل' }
];

function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function sewingTier(quantity) {
    const qty = Math.max(1, Number(quantity) || 1);
    for (const tier of SEWING_TIERS) {
        if (qty <= tier.upTo) return tier;
    }
    return SEWING_TIERS[SEWING_TIERS.length - 1];
}

function sewingEstimate(quantity) {
    const tier = sewingTier(quantity);
    return { min: tier.min, max: tier.max, amount: round2((tier.min + tier.max) / 2), label: tier.label };
}

function printingEstimate(method) {
    const key = String(method || 'none').toLowerCase();
    const found = PRINTING[key];
    if (!found) return null;
    return { method: key, min: found.min, max: found.max, amount: round2((found.min + found.max) / 2), label: found.label };
}

// The fabric price comes from the library row exactly as it was recorded. A quote-only
// material, or one with no price, has no amount: the estimate stops here rather than
// borrowing a number from somewhere else.
function fabricCost(material, metres) {
    if (!material) return { ok: false, reason: 'No material chosen for this piece.' };
    if (Number(material.quote_only) === 1 || material.price_amount === null || material.price_amount === undefined) {
        return { ok: false, reason: 'The chosen material is quote only, so the fabric cost is not known yet.' };
    }
    if (String(material.price_unit || '') !== 'per_metre') {
        return { ok: false, reason: 'The chosen material is priced per ' + String(material.price_unit || 'unit').replace('per_', '') + ', not per metre.' };
    }
    const length = Number(metres);
    if (!Number.isFinite(length) || length <= 0) {
        return { ok: false, reason: 'The metres of fabric for this piece are not recorded.' };
    }
    return {
        ok: true,
        metres: round2(length),
        unit_price: Number(material.price_amount),
        amount: round2(length * Number(material.price_amount))
    };
}

// Spread the margin over the lines that carry cost, so they add to the total. Delivery
// is a pass-through to the courier and takes none of the margin, which is what the
// recorded assumption says.
const MARGIN_BEARING = ['design', 'materials', 'making'];

function allocateWithMargin(lines, margin) {
    const base = lines
        .filter((line) => MARGIN_BEARING.includes(line.key))
        .reduce((sum, line) => sum + line.amount, 0);
    const allocated = lines.map((line) => {
        if (base <= 0 || !MARGIN_BEARING.includes(line.key)) return { ...line };
        return { ...line, amount: round2(line.amount + margin * (line.amount / base)) };
    });
    // Every line counts towards the total, margin-bearing or not.
    const target = round2(lines.reduce((sum, line) => sum + line.amount, 0) + margin);
    const current = round2(allocated.reduce((sum, line) => sum + line.amount, 0));
    const drift = round2(target - current);
    if (drift !== 0) {
        // The last margin-bearing line takes the rounding, so the sum is exact.
        for (let i = allocated.length - 1; i >= 0; i -= 1) {
            if (MARGIN_BEARING.includes(allocated[i].key) && allocated[i].amount > 0) {
                allocated[i].amount = round2(allocated[i].amount + drift);
                break;
            }
        }
    }
    return { lines: allocated, total: target };
}

function computeEstimate(input) {
    const material = (input && input.material) || null;
    const quantity = Math.max(1, Number(input && input.quantity) || 1);
    const delivery = Math.max(0, Number(input && input.delivery) || 0);
    const designFee = Math.max(0, Number(input && input.designFee) || 0);
    const printing = printingEstimate(input && input.printing);

    const fabric = fabricCost(material, input && input.metres);
    if (!fabric.ok) {
        return {
            state: 'price_on_request',
            reason: fabric.reason,
            missing: ['fabric'],
            currency: 'EGP'
        };
    }
    if (!printing) {
        return {
            state: 'price_on_request',
            reason: 'The printing method for this piece is not recorded.',
            missing: ['printing'],
            currency: 'EGP'
        };
    }

    const sewing = sewingEstimate(quantity);
    const sewingTotal = round2(sewing.amount * quantity);
    const printingTotal = round2(printing.amount * quantity);
    const fabricTotal = round2(fabric.amount * quantity);
    const making = round2(sewingTotal + printingTotal);

    // The margin is a share of everything the work costs, delivery excluded, because
    // delivery is a pass-through to the courier.
    const marginBase = round2(designFee + fabricTotal + making);
    const margin = round2(marginBase * PLATFORM_MARGIN_RATE);

    const customerBase = [
        { key: 'design', label_en: 'Design and preparation', label_ar: 'التصميم والتحضير', amount: round2(designFee) },
        { key: 'materials', label_en: 'Materials', label_ar: 'الخامات', amount: fabricTotal },
        { key: 'making', label_en: 'Making', label_ar: 'التصنيع', amount: making },
        { key: 'delivery', label_en: 'Delivery', label_ar: 'التوصيل', amount: round2(delivery) }
    ];
    const customer = allocateWithMargin(customerBase, margin);

    return {
        state: 'estimated',
        currency: 'EGP',
        quantity: quantity,
        customer: {
            lines: customer.lines,
            total: customer.total
        },
        // Internal only: what the work costs, what the platform keeps, and every
        // assumption in one place so the estimate can be defended later.
        cost: {
            fabric: { metres: fabric.metres, unit_price: fabric.unit_price, per_piece: fabric.amount, total: fabricTotal },
            sewing: { tier: sewing.label, min: sewing.min, max: sewing.max, per_piece: sewing.amount, total: sewingTotal },
            printing: { method: printing.method, label: printing.label, min: printing.min, max: printing.max, per_piece: printing.amount, total: printingTotal },
            design_fee: round2(designFee),
            delivery: round2(delivery),
            margin_base: marginBase,
            margin_rate: PLATFORM_MARGIN_RATE,
            margin: margin
        },
        assumptions: [
            'Sewing uses the midpoint of the researched range for ' + sewing.label + ' (' + sewing.min + '–' + sewing.max + ' EGP).',
            printing.amount > 0
                ? 'Printing uses the midpoint of the researched range for ' + printing.label.toLowerCase() + ' (' + printing.min + '–' + printing.max + ' EGP).'
                : 'No printing on this piece.',
            'Platform margin is ' + Math.round(PLATFORM_MARGIN_RATE * 100) + '% of design, materials and making, spread across the customer lines.',
            'Delivery is passed through at cost.'
        ]
    };
}

// What the customer is allowed to see.
function customerView(estimate) {
    if (!estimate || estimate.state !== 'estimated') {
        return {
            state: 'price_on_request',
            reason: (estimate && estimate.reason) || 'This piece is priced on request.',
            currency: (estimate && estimate.currency) || 'EGP'
        };
    }
    return {
        state: 'estimated',
        currency: estimate.currency,
        lines: estimate.customer.lines.map((line) => ({ key: line.key, label_en: line.label_en, label_ar: line.label_ar, amount: line.amount })),
        total: estimate.customer.total
    };
}

module.exports = {
    SEWING_TIERS,
    PRINTING,
    PLATFORM_MARGIN_RATE,
    CUSTOMER_LINES,
    round2,
    sewingTier,
    sewingEstimate,
    printingEstimate,
    fabricCost,
    computeEstimate,
    customerView
};
