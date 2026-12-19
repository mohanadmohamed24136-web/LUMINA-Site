// What a sale actually divides into.
//
// The designer panel used to credit the designer the whole item price, which means a
// sale that costs anything at all to make loses money on paper. The split is:
//
//   sale            what the customer paid for the piece
//   making cost     what the workshop charges to make it, recorded on the order
//   remainder       sale - making cost
//   designer fee    the rate below, of the remainder (not of the sale)
//   LUMINA margin   what is left of the remainder after the designer's share
//
// The fee is computed from the remainder on purpose: paying a percentage of the whole
// sale while also paying the workshop is how a marketplace ends up underwater on its
// cheapest pieces.
//
// The rate is one number, set in DESIGNER_FEE_RATE. Twenty percent is a placeholder
// the owner has not confirmed, so every surface that shows it says so.

const DEFAULT_RATE = 0.2;

function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function configuredRate(env) {
    const source = env || process.env || {};
    const raw = Number(source.DESIGNER_FEE_RATE);
    if (!Number.isFinite(raw)) return DEFAULT_RATE;
    // A rate outside 0..1 is a typo, not a decision. Fall back rather than pay 200%.
    if (raw < 0 || raw > 1) return DEFAULT_RATE;
    return raw;
}

function rateIsDefault(env) {
    const source = env || process.env || {};
    const raw = Number(source.DESIGNER_FEE_RATE);
    return !Number.isFinite(raw) || raw < 0 || raw > 1;
}

// One line of the split. A missing making cost is not zero: it is unknown, and the
// split says so instead of paying the designer out of money that has not been spent yet.
function splitLine(input) {
    const sale = round2(input && input.sale);
    const rate = configuredRate(input && input.env);
    const hasMaking = input && input.making !== null && input.making !== undefined && input.making !== '';
    const making = hasMaking ? round2(input.making) : null;
    const base = {
        sale: sale,
        making: making,
        rate: rate,
        rate_is_default: rateIsDefault(input && input.env),
        currency: (input && input.currency) || 'EGP'
    };
    if (making === null) {
        return Object.assign(base, {
            known: false,
            basis: 'making-cost-not-recorded',
            remainder: null,
            designer_fee: null,
            lumina_margin: null
        });
    }
    const remainder = round2(sale - making);
    if (remainder <= 0) {
        // The workshop costs as much as the piece sold for. The designer gets nothing
        // and LUMINA carries the loss; that is the honest reading, not a hidden zero.
        return Object.assign(base, {
            known: true,
            basis: 'no-remainder',
            remainder: remainder,
            designer_fee: 0,
            lumina_margin: remainder
        });
    }
    const designerFee = round2(remainder * rate);
    return Object.assign(base, {
        known: true,
        basis: 'sale-minus-making',
        remainder: remainder,
        designer_fee: designerFee,
        lumina_margin: round2(remainder - designerFee)
    });
}

// A whole order: one line per piece, with a total that only counts the lines whose
// making cost is recorded, plus the number of pieces still missing one.
function splitOrder(items, env, currency) {
    const lines = (items || []).map(function (item) {
        const quantity = Number(item.quantity) || 1;
        const line = splitLine({
            sale: (Number(item.price) || 0) * quantity,
            making: (item.making_cost === null || item.making_cost === undefined)
                ? null
                : (Number(item.making_cost) || 0) * quantity,
            env: env,
            currency: currency
        });
        return Object.assign(line, {
            item_id: item.id === undefined ? null : item.id,
            product_name: item.product_name || null,
            quantity: quantity
        });
    });
    const known = lines.filter(function (line) { return line.known; });
    const missing = lines.filter(function (line) { return !line.known; });
    return {
        rate: configuredRate(env),
        rate_is_default: rateIsDefault(env),
        currency: currency || 'EGP',
        lines: lines,
        totals: {
            sale: round2(known.reduce(function (sum, l) { return sum + l.sale; }, 0)),
            making: round2(known.reduce(function (sum, l) { return sum + l.making; }, 0)),
            remainder: round2(known.reduce(function (sum, l) { return sum + l.remainder; }, 0)),
            designer_fee: round2(known.reduce(function (sum, l) { return sum + l.designer_fee; }, 0)),
            lumina_margin: round2(known.reduce(function (sum, l) { return sum + l.lumina_margin; }, 0)),
            lines_without_making_cost: missing.length,
            sale_without_making_cost: round2(missing.reduce(function (sum, l) { return sum + l.sale; }, 0))
        }
    };
}

module.exports = { DEFAULT_RATE, round2, configuredRate, rateIsDefault, splitLine, splitOrder };
