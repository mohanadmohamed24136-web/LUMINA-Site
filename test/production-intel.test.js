const test = require('node:test');
const assert = require('node:assert');
const intel = require('../backend/lib/production-intel');

const full = {
    item: { id: 1, production_stage: 'delivery' },
    order: { status: 'delivered', delivered_at: '2026-12-10T00:00:00Z' },
    spec: { id: 9, title: 'Linen overshirt', current_version: 3 },
    specApprovals: [{ spec_version: 3, user_email: 'c@example.com', approved_at: '2026-12-01T00:00:00Z' }],
    snapshot: { values_json: JSON.stringify({ chest: 100 }) },
    versions: [{ version: 2, values_json: JSON.stringify({ chest: 100 }) }],
    check: { passed: 1, tolerance_cm: 1, measured_at: '2026-12-09T00:00:00Z' },
    cases: [{ kind: 'repair', resolved_at: '2026-12-11T00:00:00Z', cost_egp: 150 }],
    events: [{ to_stage: 'in_production' }, { to_stage: 'delivery' }],
    material: { name: 'Linen', composition: '100% linen' }
};

test('a complete record has no gaps and names its evidence', () => {
    const record = intel.qualityChecklist(full);
    assert.deepEqual(record.missing, []);
    assert.equal(record.complete, true);
    const cut = record.lines.find((l) => l.key === 'measurement_version');
    assert.match(cut.evidence, /version 2/);
    const material = record.lines.find((l) => l.key === 'material');
    assert.match(material.evidence, /Linen, 100% linen/);
});

test('an empty record lists what is missing rather than pretending', () => {
    const record = intel.qualityChecklist({ item: { id: 2 }, order: { status: 'confirmed' } });
    assert.equal(record.complete, false);
    assert.ok(record.missing.includes('design_reference'));
    assert.ok(record.missing.includes('measurement_version'));
    assert.ok(record.missing.includes('delivery'));
    const summary = intel.qualitySummary(record);
    assert.ok(summary.sentences.some((s) => /Not on this record yet/.test(s)));
    assert.equal(summary.complete, false);
});

test('an unapproved tech pack version is not an approval', () => {
    const record = intel.qualityChecklist(Object.assign({}, full, {
        specApprovals: [{ spec_version: 2, user_email: 'c@example.com' }]
    }));
    const line = record.lines.find((l) => l.key === 'tech_pack_approval');
    assert.equal(line.present, false);
});

test('monitoring names the next action, not just the problem', () => {
    const items = intel.monitoringItems({
        now: '2026-12-13T00:00:00Z',
        openByPartner: { 5: 4 },
        items: [
            { id: 1, order_id: 10, order_code: 'LUM-1', product_name: 'Shirt', production_stage: 'in_production', promised_by: '2026-12-10T00:00:00Z', material_name: null, partner_id: 5 },
            { id: 2, order_id: 11, order_code: 'LUM-2', product_name: 'Dress', production_stage: 'cutting', promised_by: '2026-12-14T00:00:00Z', material_name: 'Linen', spec_current_version: 4, spec_approved_current: false },
            { id: 3, order_id: 12, order_code: 'LUM-3', product_name: 'Trousers', production_stage: 'delivery', promised_by: '2026-01-01T00:00:00Z', material_name: 'Wool' }
        ]
    });
    const kinds = items.map((i) => i.kind);
    assert.ok(kinds.includes('missing_material'));
    assert.ok(kinds.includes('late'));
    assert.ok(kinds.includes('due_soon'));
    assert.ok(kinds.includes('unapproved_spec'));
    assert.ok(kinds.includes('capacity'));
    assert.equal(kinds.includes('late') && items.some((i) => i.item_id === 3), false);
    for (const item of items) assert.ok(item.action && item.action.length > 10);
    assert.equal(items[0].severity, 'high');
});

test('partners are not ranked on history that does not exist', () => {
    const partners = [
        { id: 1, business_name: 'A', garment_categories: 'shirts', verification_state: 'verified', open_pieces: 0 },
        { id: 2, business_name: 'B', garment_categories: 'dresses', verification_state: 'unverified', open_pieces: 5 }
    ];
    const result = intel.rankPartners(partners, { garment_category: 'shirt', location: 'Tanta' });
    assert.match(result.note, /No partner has a completed piece/);
    assert.equal(result.ranked[0].name, 'A');
    assert.ok(result.ranked[0].reasons.length > 0);
    assert.match(result.ranked[0].caveat, /capability only/);

    const withHistory = intel.rankPartners([
        { id: 1, business_name: 'A', garment_categories: 'shirts', completed_pieces: 4, avg_completion_days: 9, open_pieces: 0 },
        { id: 3, business_name: 'C', garment_categories: 'shirts', completed_pieces: 0, open_pieces: 0 }
    ], { garment_category: 'shirt' });
    assert.match(withHistory.note, /1 of 2 partner/);
    assert.ok(withHistory.ranked[0].reasons.some((r) => /Average 9 days/.test(r)));
});

test('a partner that matches nothing is not returned as a low score', () => {
    const result = intel.rankPartners([
        { id: 1, business_name: 'Print shop', garment_categories: 'printing', specialties: 'mugs', open_pieces: 0 }
    ], { garment_category: 'tailoring' });
    assert.deepEqual(result.ranked, []);
    assert.match(result.note, /nothing to recommend yet/);
});

test('a partner already at its recorded capacity is pushed down with the number in the reason', () => {
    const partners = [
        { id: 1, business_name: 'Full shop', garment_categories: 'shirt', area: 'Tanta', verification_state: 'verified', open_pieces: 6, capacity_pieces_month: 6, completed_pieces: 0 },
        { id: 2, business_name: 'Room to spare', garment_categories: 'shirt', area: 'Tanta', verification_state: 'verified', open_pieces: 1, capacity_pieces_month: 6, completed_pieces: 0 }
    ];
    const result = intel.rankPartners(partners, { garment_category: 'shirt' });
    assert.equal(result.ranked[0].name, 'Room to spare');
    const full = result.ranked.find((r) => r.name === 'Full shop');
    assert.ok(full.reasons.some((r) => /recorded capacity of 6 a month/.test(r)));
    assert.equal(full.capacity_pieces_month, 6);
});

test('measured on-time history adds a reason and says it as a count, not a percentage', () => {
    const partners = [
        { id: 3, business_name: 'Reliable', garment_categories: 'shirt', area: 'Tanta', verification_state: 'verified', open_pieces: 0, completed_pieces: 3, avg_completion_days: 5, on_time_pieces: 3, late_pieces: 0 },
        { id: 4, business_name: 'Slow', garment_categories: 'shirt', area: 'Tanta', verification_state: 'verified', open_pieces: 0, completed_pieces: 3, avg_completion_days: 5, on_time_pieces: 0, late_pieces: 3 }
    ];
    const result = intel.rankPartners(partners, { garment_category: 'shirt' });
    const reliable = result.ranked.find((r) => r.name === 'Reliable');
    const slow = result.ranked.find((r) => r.name === 'Slow');
    assert.ok(reliable.reasons.some((r) => /on time 3 of 3/.test(r)));
    assert.ok(slow.reasons.some((r) => /on time 0 of 3/.test(r)));
    assert.ok(reliable.score > slow.score);
    assert.equal(/%/.test(JSON.stringify(result)), false);
});

test('defect cases are counted against the partner with the number shown', () => {
    const partners = [{ id: 5, business_name: 'Rework', garment_categories: 'shirt', verification_state: 'verified', completed_pieces: 2, avg_completion_days: 6, defect_cases: 2 }];
    const result = intel.rankPartners(partners, { garment_category: 'shirt' });
    assert.ok(result.ranked[0].reasons.some((r) => /2 defect or repair case/.test(r)));
});

test('when no partner has a capacity, the note says capacity is not part of the ranking', () => {
    const partners = [{ id: 6, business_name: 'Uncalled', garment_categories: 'shirt', verification_state: 'unverified' }];
    const result = intel.rankPartners(partners, { garment_category: 'shirt' });
    assert.match(result.note, /no recorded capacity, so capacity is not part of their ranking/);
});
