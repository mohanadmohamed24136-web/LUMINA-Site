// Milestone one: what a garment's record can honestly say, what is going wrong on the
// floor, and which partner a piece should go to.
//
// Three rules run through all of it. A checklist line is present only when a row backs
// it. A monitoring item names what to do about it, not just that something is wrong. And
// a partner is never ranked on history that does not exist: with no completed pieces the
// answer says so and ranks on capability alone, labelled as such.

const DEADLINE_SOON_DAYS = 3;
const CAPACITY_OPEN_LIMIT = 3;

// The record a customer can read. Every line names the row it came from, and a missing
// line is missing, not "pending".
function parseValues(value) {
    if (!value) return {};
    if (typeof value === 'object') return value;
    try { return JSON.parse(value); } catch (err) { return {}; }
}

function qualityChecklist(input) {
    const ctx = input || {};
    const item = ctx.item || {};
    const order = ctx.order || {};
    const spec = ctx.spec || null;
    const approvals = ctx.specApprovals || [];
    const snapshot = ctx.snapshot || null;
    const versions = ctx.versions || [];
    const check = ctx.check || null;
    const cases = ctx.cases || [];
    const events = ctx.events || [];
    const lines = [];

    const approvedSpec = spec ? approvals.filter((a) => Number(a.spec_version) === Number(spec.current_version)) : [];
    lines.push({
        key: 'design_reference',
        label: 'Approved design reference',
        present: !!spec,
        evidence: spec ? 'Tech pack for ' + (spec.title || 'this piece') + ', version ' + spec.current_version : 'No tech pack recorded'
    });
    lines.push({
        key: 'tech_pack_approval',
        label: 'Customer approved the tech pack version',
        present: approvedSpec.length > 0,
        evidence: approvedSpec.length ? 'Approved by ' + approvedSpec[0].user_email + ' on ' + String(approvedSpec[0].approved_at || '').slice(0, 10) : 'No approval recorded for the current version'
    });

    let cutVersion = null;
    if (snapshot && versions.length) {
        // Compare the numbers, not their storage: a snapshot and a version hold the same
        // object whether the driver handed it back as JSON or as text.
        const target = JSON.stringify(parseValues(snapshot.values_json));
        const match = versions.find((v) => JSON.stringify(parseValues(v.values_json)) === target);
        cutVersion = match ? match.version : null;
    }
    lines.push({
        key: 'measurement_version',
        label: 'Measurement version the piece was cut from',
        present: !!snapshot,
        evidence: snapshot ? (cutVersion ? 'Sheet version ' + cutVersion + ' matches the snapshot on this piece' : 'Snapshot recorded, version not matched') : 'No measurement sheet attached to this piece'
    });

    const material = ctx.material || null;
    lines.push({
        key: 'material',
        label: 'Material',
        present: !!material,
        evidence: material ? (material.name || 'Material recorded') + (material.composition ? ', ' + material.composition : '') : 'No material recorded for this piece'
    });

    const stagesSeen = new Set(events.map((e) => String(e.to_stage || '')));
    lines.push({
        key: 'production_checklist',
        label: 'Production steps recorded',
        present: events.length > 0,
        evidence: events.length ? events.length + ' stage change(s) on record: ' + Array.from(stagesSeen).filter(Boolean).join(', ') : 'No production steps recorded'
    });

    lines.push({
        key: 'inspection',
        label: 'Inspection against the measurements',
        present: !!check,
        evidence: check ? (Number(check.passed) === 1 ? 'Passed at ' + check.tolerance_cm + ' cm tolerance on ' + String(check.measured_at || '').slice(0, 10) : 'Failed at ' + check.tolerance_cm + ' cm tolerance on ' + String(check.measured_at || '').slice(0, 10)) : 'No inspection recorded'
    });

    const defects = cases.filter((c) => c.kind === 'defect' || c.kind === 'repair');
    const corrections = cases.filter((c) => c.resolved_at);
    lines.push({
        key: 'defects',
        label: 'Documented defects',
        present: defects.length > 0,
        evidence: defects.length ? defects.length + ' defect case(s) recorded' : 'No defect recorded'
    });
    lines.push({
        key: 'corrections',
        label: 'Corrections',
        present: corrections.length > 0,
        evidence: corrections.length ? corrections.length + ' case(s) resolved, cost recorded where known' : 'No correction recorded'
    });

    const delivered = String(order.status || '') === 'delivered' || String(item.production_stage || '') === 'delivery';
    lines.push({
        key: 'final_approval',
        label: 'Final approval',
        present: !!check && Number(check.passed) === 1,
        evidence: check ? (Number(check.passed) === 1 ? 'Approved after inspection' : 'Not approved: inspection did not pass') : 'Not approved yet'
    });
    lines.push({
        key: 'delivery',
        label: 'Delivery confirmed',
        present: delivered,
        evidence: delivered ? 'Delivered' + (order.delivered_at ? ' on ' + String(order.delivered_at).slice(0, 10) : '') : 'Not delivered yet'
    });

    const missing = lines.filter((l) => !l.present).map((l) => l.key);
    return { lines: lines, missing: missing, complete: missing.length === 0 };
}

// The plain sentences a customer reads. Only what the rows say, in their words.
function qualitySummary(record) {
    const lines = (record && record.lines) || [];
    const by = {};
    for (const line of lines) by[line.key] = line;
    const sentences = [];
    if (by.design_reference && by.design_reference.present) sentences.push(by.design_reference.evidence + '.');
    if (by.measurement_version && by.measurement_version.present) sentences.push(by.measurement_version.evidence + '.');
    if (by.material && by.material.present) sentences.push('Made in ' + by.material.evidence + '.');
    if (by.inspection && by.inspection.present) sentences.push(by.inspection.evidence + '.');
    if (by.corrections && by.corrections.present) sentences.push(by.corrections.evidence + '.');
    if (by.delivery && by.delivery.present) sentences.push(by.delivery.evidence + '.');
    if (record && record.missing && record.missing.length) {
        sentences.push('Not on this record yet: ' + record.missing.join(', ').replace(/_/g, ' ') + '.');
    }
    return { sentences: sentences, complete: !!(record && record.complete) };
}

function daysBetween(a, b) {
    const first = a instanceof Date ? a : new Date(a);
    const second = b instanceof Date ? b : new Date(b);
    if (Number.isNaN(first.getTime()) || Number.isNaN(second.getTime())) return null;
    return Math.ceil((first.getTime() - second.getTime()) / 86400000);
}

// What is actually going wrong, each with the next thing to do about it.
function monitoringItems(input) {
    const rows = (input && input.items) || [];
    const now = (input && input.now) || new Date();
    const openByPartner = (input && input.openByPartner) || {};
    const items = [];
    for (const row of rows) {
        const delivered = String(row.production_stage || '') === 'delivery';
        if (delivered) continue;
        const label = (row.product_name || 'Piece ' + row.id) + ' (' + (row.order_code || row.order_id) + ')';
        if (!row.material_name && !row.spec_fabric) {
            items.push({
                kind: 'missing_material', severity: 'high', item_id: row.id,
                what: label + ' has no material recorded',
                action: 'Record the material on the estimate or the tech pack before cutting'
            });
        }
        const daysLeft = row.promised_by ? daysBetween(row.promised_by, now) : null;
        if (daysLeft !== null && daysLeft < 0) {
            items.push({
                kind: 'late', severity: 'high', item_id: row.id,
                what: label + ' is ' + Math.abs(daysLeft) + ' day(s) past the promised date',
                action: 'Contact the customer with a real date, or move the piece to a partner who can take it'
            });
        } else if (daysLeft !== null && daysLeft <= DEADLINE_SOON_DAYS) {
            items.push({
                kind: 'due_soon', severity: 'medium', item_id: row.id,
                what: label + ' is due in ' + daysLeft + ' day(s)',
                action: 'Confirm the piece is on the table today'
            });
        }
        if (row.spec_current_version && !row.spec_approved_current) {
            items.push({
                kind: 'unapproved_spec', severity: 'high', item_id: row.id,
                what: label + ' has a tech pack version the customer has not approved',
                action: 'Ask the customer to approve the current version before more work is done'
            });
        }
        const partner = row.partner_id;
        if (partner && Number(openByPartner[partner] || 0) > CAPACITY_OPEN_LIMIT) {
            items.push({
                kind: 'capacity', severity: 'medium', item_id: row.id,
                what: 'The partner holding ' + label + ' already has ' + openByPartner[partner] + ' open pieces',
                action: 'Check with the partner whether this piece can still be finished on time'
            });
        }
    }
    const order = { high: 0, medium: 1 };
    items.sort((a, b) => (order[a.severity] - order[b.severity]));
    return items;
}

// Which partner a piece should go to, and why. Capability is what we know; history is
// only used when there is some, and when there is not the answer says so.
function rankPartners(partners, need) {
    const want = need || {};
    const garment = String(want.garment_category || '').toLowerCase();
    const location = String(want.location || '').toLowerCase();
    const ranked = [];
    for (const partner of partners || []) {
        const categories = String(partner.garment_categories || '').toLowerCase();
        const specialties = String(partner.specialties || '').toLowerCase();
        const reasons = [];
        let score = 0;
        let capability = false;
        if (garment && (categories.indexOf(garment) !== -1 || specialties.indexOf(garment) !== -1)) {
            capability = true;
            score += 3;
            reasons.push('Lists ' + garment + ' in its categories or specialties');
        }
        if (location && String(partner.area || '').toLowerCase().indexOf(location) !== -1) {
            score += 1;
            reasons.push('Same area (' + partner.area + ')');
        }
        if (String(partner.verification_state || '') === 'verified') {
            score += 2;
            reasons.push('Verified partner');
        }
        const completed = Number(partner.completed_pieces || 0);
        if (completed > 0 && Number(partner.avg_completion_days || 0) > 0) {
            score += Math.max(0, 3 - Number(partner.avg_completion_days) / 7);
            reasons.push('Average ' + partner.avg_completion_days + ' days over ' + completed + ' recorded piece(s)');
        }
        const open = Number(partner.open_pieces || 0);
        const capacity = Number(partner.capacity_pieces_month || 0);
        if (capacity > 0 && open >= capacity) {
            score -= 2;
            reasons.push(open + ' open pieces against a recorded capacity of ' + capacity + ' a month');
        } else if (open >= CAPACITY_OPEN_LIMIT) {
            score -= 2;
            reasons.push(open + ' open pieces already');
        }
        // What the partner actually did, measured from stage records rather than from a
        // number somebody typed. Shown as "N of M", never as a percentage.
        const onTime = Number(partner.on_time_pieces || 0);
        const late = Number(partner.late_pieces || 0);
        if (onTime + late > 0) {
            score += 2 * (onTime / (onTime + late));
            reasons.push('Delivered on time ' + onTime + ' of ' + (onTime + late) + ' piece(s) with a promised date');
        }
        const defects = Number(partner.defect_cases || 0);
        if (defects > 0) {
            score -= 1;
            reasons.push(defects + ' defect or repair case(s) on record');
        }
        ranked.push({
            partner_id: partner.id,
            name: partner.business_name,
            score: Math.round(score * 10) / 10,
            capability_match: capability,
            history_pieces: completed,
            capacity_pieces_month: capacity > 0 ? capacity : null,
            on_time_pieces: onTime,
            late_pieces: late,
            defect_cases: defects,
            reasons: reasons,
            caveat: completed === 0 ? 'No completed pieces on record, so this is ranked on capability only' : null
        });
    }
    ranked.sort((a, b) => b.score - a.score);
    // A partner that matches nothing and has no history is not a recommendation with a
    // low score; it is not a recommendation. Saying so beats a list of zeroes.
    const useful = ranked.filter((r) => r.capability_match || r.score > 0 || r.history_pieces > 0);
    const withHistory = useful.filter((r) => r.history_pieces > 0).length;
    let note;
    if (useful.length === 0) {
        note = 'No recorded partner matches this garment and none has completed a piece, so there is nothing to recommend yet. The list is empty rather than ranked on nothing.';
    } else if (withHistory === 0) {
        note = 'No partner has a completed piece on record yet, so nothing here is ranked on performance. The order is capability and location only.';
    } else {
        note = withHistory + ' of ' + useful.length + ' partner(s) have recorded history; the rest are ranked on capability only.';
    }
    const withCapacity = useful.filter((r) => Number(r.capacity_pieces_month || 0) > 0).length;
    if (useful.length && withCapacity < useful.length) {
        note += ' ' + (useful.length - withCapacity) + ' of ' + useful.length + ' have no recorded capacity, so capacity is not part of their ranking.';
    }
    return { ranked: useful, note: note };
}

module.exports = {
    DEADLINE_SOON_DAYS,
    CAPACITY_OPEN_LIMIT,
    qualityChecklist,
    qualitySummary,
    monitoringItems,
    rankPartners
};
