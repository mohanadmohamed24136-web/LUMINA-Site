// Swapping one fabric for another, with the customer's agreement.
//
// Three rules, all from the blueprint and all enforced here rather than in a page:
//   1. A substitution is a proposal, not a change. Nothing is used until the customer
//      approves it, and both the proposal and the approval stay on the order.
//   2. The price impact is arithmetic on the library's own numbers. A material with no
//      price (quote only) cannot be compared, so it cannot be part of a difference
//      that pretends to be a number.
//   3. A cancelled order has nothing to substitute, and once a piece is being cut the
//      fabric is already on the table: both are refused.

const STATES = ['proposed', 'approved', 'declined', 'withdrawn'];

const LABELS = {
    proposed: 'Waiting for the customer',
    approved: 'Approved by the customer',
    declined: 'Declined by the customer',
    withdrawn: 'Withdrawn by the designer'
};

// Where a piece has to be for a fabric swap to still be possible.
const TOO_LATE_STAGES = ['in_production', 'quality_check', 'delivery'];

function round2(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}

function label(state) {
    return LABELS[state] || LABELS.proposed;
}

// The metres on the order's agreement, or the listing's own figure, or nothing.
function metresFor(value) {
    const metres = Number(value);
    return Number.isFinite(metres) && metres > 0 ? Math.round(metres * 1000) / 1000 : null;
}

// What the change costs or saves, from the library prices only. A quote-only side has
// no price, so the answer is "not comparable" with the reason, never a zero.
function priceImpact(input) {
    const metres = metresFor(input && input.metres);
    const from = input && input.from;
    const to = input && input.to;
    if (!from || !to) return { comparable: false, reason: 'One of the two fabrics is missing from the record.', delta: null };
    if (from.quote_only || from.price_amount === null || from.price_amount === undefined) {
        return { comparable: false, reason: from.name + ' has no published price, so there is no figure to compare against.', delta: null };
    }
    if (to.quote_only || to.price_amount === null || to.price_amount === undefined) {
        return { comparable: false, reason: to.name + ' is quote only, so its price cannot be compared with anything.', delta: null };
    }
    const fromUnit = String(from.price_unit || '');
    const toUnit = String(to.price_unit || '');
    if (fromUnit !== toUnit) {
        return { comparable: false, reason: 'One price is per metre and the other per kilogram, so the two cannot be subtracted.', delta: null };
    }
    if (!metres) return { comparable: false, reason: 'The order does not record how many metres this piece needs.', delta: null };
    const fromTotal = round2(Number(from.price_amount) * metres);
    const toTotal = round2(Number(to.price_amount) * metres);
    return {
        comparable: true,
        reason: null,
        metres: metres,
        unit: fromUnit,
        from_total: fromTotal,
        to_total: toTotal,
        delta: round2(toTotal - fromTotal),
        direction: toTotal === fromTotal ? 'same' : (toTotal > fromTotal ? 'more' : 'less')
    };
}

// Whether a proposal may even be made, and why not when it may not.
function canPropose(input) {
    const order = (input && input.order) || {};
    const item = (input && input.item) || {};
    const from = input && input.from;
    const to = input && input.to;
    if (String(order.status || '') === 'cancelled') return { ok: false, reason: 'This order is cancelled; there is nothing to make.' };
    if (TOO_LATE_STAGES.includes(String(item.production_stage || ''))) {
        return { ok: false, reason: 'This piece is already in production; the fabric is cut.' };
    }
    if (!to) return { ok: false, reason: 'Choose the fabric you want to use instead.' };
    if (from && to && Number(from.id) === Number(to.id)) return { ok: false, reason: 'That is the fabric already on the order.' };
    if (String(to.availability || '') === 'out') return { ok: false, reason: to.name + ' is out of stock too.' };
    return { ok: true, reason: null };
}

function cleanProposal(body) {
    const reason = String((body && body.reason) || '').trim().slice(0, 500);
    const materialId = parseInt(body && body.to_material_id, 10);
    const errors = [];
    const codes = [];
    if (!Number.isInteger(materialId)) { errors.push('Choose the fabric you want to use instead.'); codes.push('substitution_fabric_choice_required'); }
    if (reason.length < 10) { errors.push('Say what changed and why: the customer reads this.'); codes.push('substitution_reason_required'); }
    return { materialId: Number.isInteger(materialId) ? materialId : null, reason: reason, errors: errors, codes: codes };
}

function view(row) {
    if (!row) return null;
    return {
        id: row.id,
        order_id: row.order_id,
        order_item_id: row.order_item_id,
        from_material_id: row.from_material_id,
        from_name: row.from_name,
        from_price: row.from_price === null || row.from_price === undefined ? null : Number(row.from_price),
        from_unit: row.from_unit,
        to_material_id: row.to_material_id,
        to_name: row.to_name,
        to_price: row.to_price === null || row.to_price === undefined ? null : Number(row.to_price),
        to_unit: row.to_unit,
        metres: row.metres === null || row.metres === undefined ? null : Number(row.metres),
        delta: row.price_delta === null || row.price_delta === undefined ? null : Number(row.price_delta),
        comparable: Number(row.comparable) === 1,
        comparison_note: row.comparison_note,
        reason: row.reason,
        state: row.state,
        label: label(row.state),
        proposed_by: row.proposed_by,
        proposed_at: row.proposed_at,
        decided_by: row.decided_by,
        decided_at: row.decided_at,
        decision_note: row.decision_note
    };
}

module.exports = { STATES, LABELS, TOO_LATE_STAGES, label, priceImpact, canPropose, cleanProposal, view, metresFor };
