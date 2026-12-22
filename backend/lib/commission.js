// What a sale actually divides into.
//
// The designer panel used to credit the designer the whole item price, which means a
// sale that costs anything at all to make loses money on paper. The split is:
//
//   sale            what the customer paid for the piece
//   making cost     what the workshop charges to make it, recorded on the order
//   designer fee    a flat royalty per piece: 150 EGP
//   remainder       sale - making cost
//   LUMINA margin   the remainder after the designer's fee
//
// The fee is flat, not a percentage of anything. The owner's decision, 22 Dec: 150 EGP
// per piece on a 1,500 sale, 10% of retail, as a LAUNCH rate to be re-cut on the first
// ten real orders. It reads as a royalty for a design that is then reused, it is above
// a day rate for the hours one design takes, and it leaves the designer a storefront
// and no production risk. The earlier shape, 20% of the remainder, paid about 240 on
// the same sale and reads as a wage.
//
// The fee does not depend on the workshop's cost, so it is owed whether or not that
// cost has been recorded yet. Only LUMINA's own margin needs the cost, and the margin
// stays unknown until the cost is there.
//
// The fee is one number, set in DESIGNER_FEE_EGP.

const LAUNCH_FEE_EGP = 150;

function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function configuredFee(env) {
    const source = env || process.env || {};
    const raw = Number(source.DESIGNER_FEE_EGP);
    if (!Number.isFinite(raw)) return LAUNCH_FEE_EGP;
    // A negative fee would charge the designer for working. Fall back rather than do that.
    if (raw < 0) return LAUNCH_FEE_EGP;
    return raw;
}

// True while the fee is still the launch figure and no other one has been set.
function feeIsLaunchRate(env) {
    const source = env || process.env || {};
    const raw = Number(source.DESIGNER_FEE_EGP);
    return !Number.isFinite(raw) || raw < 0;
}

// One line of the split. A missing making cost is not zero: it is unknown, and the
// split says so instead of paying the designer out of money that has not been spent yet.
function splitLine(input) {
    const sale = round2(input && input.sale);
    const feePerPiece = configuredFee(input && input.env);
    const pieces = Number(input && input.pieces) > 0 ? Number(input.pieces) : 1;
    const hasMaking = input && input.making !== null && input.making !== undefined && input.making !== '';
    const making = hasMaking ? round2(input.making) : null;
    // Never owe more than the piece actually sold for.
    const fee = round2(Math.min(feePerPiece * pieces, Math.max(sale, 0)));
    const base = {
        sale: sale,
        making: making,
        pieces: pieces,
        fee_per_piece: feePerPiece,
        fee_is_launch_rate: feeIsLaunchRate(input && input.env),
        designer_fee: fee,
        currency: (input && input.currency) || 'EGP'
    };
    if (making === null) {
        return Object.assign(base, {
            known: false,
            basis: 'making-cost-not-recorded',
            remainder: null,
            lumina_margin: null
        });
    }
    const remainder = round2(sale - making);
    if (remainder <= 0) {
        // The workshop costs as much as the piece sold for. The designer is still owed
        // the royalty, and LUMINA carries the loss rather than hiding it.
        return Object.assign(base, {
            known: true,
            basis: 'no-remainder',
            remainder: remainder,
            lumina_margin: round2(remainder - fee)
        });
    }
    return Object.assign(base, {
        known: true,
        basis: 'sale-minus-making',
        remainder: remainder,
        lumina_margin: round2(remainder - fee)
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
            pieces: quantity,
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
        fee_per_piece: configuredFee(env),
        fee_is_launch_rate: feeIsLaunchRate(env),
        currency: currency || 'EGP',
        lines: lines,
        totals: {
            sale: round2(known.reduce(function (sum, l) { return sum + l.sale; }, 0)),
            making: round2(known.reduce(function (sum, l) { return sum + l.making; }, 0)),
            remainder: round2(known.reduce(function (sum, l) { return sum + l.remainder; }, 0)),
            // The fee is owed on every piece, including one whose making cost is not
            // recorded, because it does not depend on that cost.
            designer_fee: round2(lines.reduce(function (sum, l) { return sum + (l.designer_fee || 0); }, 0)),
            lumina_margin: round2(known.reduce(function (sum, l) { return sum + l.lumina_margin; }, 0)),
            lines_without_making_cost: missing.length,
            sale_without_making_cost: round2(missing.reduce(function (sum, l) { return sum + l.sale; }, 0))
        }
    };
}

module.exports = { LAUNCH_FEE_EGP, round2, configuredFee, feeIsLaunchRate, splitLine, splitOrder };
