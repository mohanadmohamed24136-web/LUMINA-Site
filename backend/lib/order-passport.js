// The order passport: what was agreed, what happened to it, and why it ended.
//
// An order is not only a price and a status. Behind it there is a design, the
// specification version the customer approved, the measurement sheet version the
// piece is cut from, the price they agreed to and the day they agreed to it. When
// the order moves, the move belongs to a person. When it is cancelled, the reason
// and the stage belong to the record, and the record is kept rather than deleted.
//
// Pure rules only: the tables and the HTTP routes live in routes/order-passport.js.

const PRODUCTION_STAGES = ['in_production', 'quality_check', 'delivery'];

// The five stages a customer already sees, and nothing new on top of them.
const ORDER_STATUSES = ['pending', 'processing', 'confirmed', 'shipped', 'delivered', 'cancelled'];

const STAGE_LABELS = {
    pending: 'Pending',
    processing: 'Processing',
    confirmed: 'Confirmed',
    shipped: 'Shipped',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    in_production: 'In production',
    quality_check: 'Quality check',
    delivery: 'Out for delivery'
};

function stageLabel(stage) {
    if (!stage) return 'Not started';
    return STAGE_LABELS[stage] || String(stage);
}

function isKnownStage(stage) {
    return ORDER_STATUSES.includes(stage) || PRODUCTION_STAGES.includes(stage);
}

// What the customer agreed to, frozen at the moment the order was placed. The
// specification and sheet numbers are optional because a stock piece has neither.
function buildAgreement(input) {
    const item = input && input.item ? input.item : {};
    const spec = input && input.spec ? input.spec : null;
    const sheet = input && input.sheet ? input.sheet : null;
    return {
        order_id: input.orderId,
        order_item_id: input.orderItemId,
        product_id: item.id || null,
        design_name: String(item.name || '').slice(0, 255),
        designer_email: item.designerEmail || null,
        product_type: item.product_type || 'stock',
        design_spec_id: spec && spec.spec_id ? spec.spec_id : null,
        design_spec_version: spec && spec.version ? spec.version : null,
        measurement_profile_id: sheet && sheet.id ? sheet.id : null,
        measurement_version: sheet && sheet.version ? Number(sheet.version) : null,
        unit_price: Number(item.price) || 0,
        quantity: Number(item.quantity) || 1,
        agreed_at: input.agreedAt || new Date()
    };
}

// A cancellation keeps the party, the reason and the stage it happened at. A
// cancellation with no reason is a hole in the record, so it is refused here
// rather than stored as an empty row.
function validateCancellation(input) {
    const reason = String((input && input.reason) || '').trim();
    const requestedBy = String((input && input.requestedBy) || '').trim();
    const stage = String((input && input.stage) || '').trim();
    const errors = [];
    if (reason.length < 3) errors.push('A cancellation needs a reason of at least three characters.');
    if (reason.length > 500) errors.push('Keep the cancellation reason under 500 characters.');
    if (!requestedBy) errors.push('A cancellation needs the party who asked for it.');
    if (!stage) errors.push('A cancellation needs the stage the order had reached.');
    return { ok: errors.length === 0, errors: errors, reason: reason, requestedBy: requestedBy, stage: stage };
}

function buildCancellation(input) {
    const checked = validateCancellation(input);
    return {
        order_id: input.orderId,
        requested_by: checked.requestedBy,
        requested_by_role: (input && input.requestedByRole) || 'admin',
        reason: checked.reason,
        stage_at_cancel: checked.stage,
        created_at: (input && input.at) || new Date()
    };
}

function buildStageEvent(input) {
    const from = input && input.from ? String(input.from) : null;
    const to = input && input.to ? String(input.to) : null;
    return {
        order_id: input.orderId,
        order_item_id: input.orderItemId || null,
        scope: input.orderItemId ? 'item' : 'order',
        from_stage: from,
        to_stage: to,
        actor_email: (input && input.actorEmail) || null,
        actor_role: (input && input.actorRole) || null,
        note: input && input.note ? String(input.note).slice(0, 500) : null,
        created_at: (input && input.at) || new Date()
    };
}

// The one read the console and the customer both get.
//
// The same facts, told to two different readers. The console sees who moved the
// order, by address. The customer sees the same moves in their own words, "you" or
// "LUMINA", because a customer has no business reading a member of staff's email
// address off their own order.
function passportView(input) {
    const agreements = (input && input.agreements) || [];
    const events = (input && input.events) || [];
    const cancellation = (input && input.cancellation) || null;
    const viewer = input && input.viewer === 'customer' ? 'customer' : (input && input.viewer === 'admin' ? 'admin' : null);
    const owner = input && input.customer ? input.customer : null;
    const ownerEmail = input && input.ownerEmail ? String(input.ownerEmail).toLowerCase() : null;
    const forCustomer = viewer === 'customer';
    const view = {
        order: input && input.order ? input.order : null,
        agreements: agreements.map((row) => ({
            order_item_id: row.order_item_id,
            design_name: row.design_name,
            designer_email: row.designer_email,
            product_type: row.product_type,
            specification: row.design_spec_version
                ? { id: row.design_spec_id, version: Number(row.design_spec_version) }
                : null,
            measurement: row.measurement_version
                ? { profile_id: row.measurement_profile_id, version: Number(row.measurement_version) }
                : null,
            material: row.material_name ? { id: row.material_id || null, name: row.material_name } : null,
            unit_price: Number(row.unit_price) || 0,
            quantity: Number(row.quantity) || 1,
            agreed_at: row.agreed_at
        })),
        stages: events.map((row) => ({
            at: row.created_at,
            scope: row.scope,
            order_item_id: row.order_item_id,
            from: row.from_stage,
            to: row.to_stage,
            from_label: stageLabel(row.from_stage),
            to_label: stageLabel(row.to_stage),
            actor: forCustomer
                ? (ownerEmail && String(row.actor_email || '').toLowerCase() === ownerEmail ? 'you' : 'LUMINA')
                : row.actor_email,
            actor_role: row.actor_role,
            note: row.note
        })),
        cancellation: cancellation
            ? {
                requested_by: forCustomer
                    ? (ownerEmail && String(cancellation.requested_by || '').toLowerCase() === ownerEmail ? 'you' : 'LUMINA')
                    : cancellation.requested_by,
                requested_by_role: cancellation.requested_by_role,
                reason: cancellation.reason,
                stage_at_cancel: cancellation.stage_at_cancel,
                stage_label: stageLabel(cancellation.stage_at_cancel),
                at: cancellation.created_at
            }
            : null
    };
    if (viewer) view.viewer = viewer;
    if (owner) view.customer = owner;
    return view;
}

module.exports = {
    PRODUCTION_STAGES,
    ORDER_STATUSES,
    STAGE_LABELS,
    stageLabel,
    isKnownStage,
    buildAgreement,
    validateCancellation,
    buildCancellation,
    buildStageEvent,
    passportView
};
