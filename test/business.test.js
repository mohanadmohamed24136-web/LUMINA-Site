const test = require('node:test');
const assert = require('node:assert');
const rules = require('../backend/lib/business');

test('a size distribution is counts per size, and nothing else', () => {
    assert.deepEqual(rules.normaliseSizes({ S: '10', M: 20, XL: 0, ZZ: 5, L: 2.5 }), { S: 10, M: 20 });
    assert.equal(rules.sizeTotal({ S: 10, M: 20 }), 30);
    assert.deepEqual(rules.normaliseSizes(null), {});
    assert.deepEqual(rules.normaliseSizes({ bust: 92, waist: 74 }), {});
});

test('tiers climb in quantity and fall in price, or they are refused', () => {
    const ok = rules.cleanTiers([{ min_quantity: 50, unit_price: 300 }, { min_quantity: 10, unit_price: 420 }]);
    assert.equal(ok.error, null);
    assert.deepEqual(ok.tiers.map((t) => t.min_quantity), [10, 50]);
    assert.equal(rules.cleanTiers([{ min_quantity: 10, unit_price: 300 }, { min_quantity: 50, unit_price: 400 }]).error, 'A larger tier cannot cost more per unit than a smaller one');
    assert.equal(rules.cleanTiers([{ min_quantity: 10, unit_price: 300 }, { min_quantity: 10, unit_price: 280 }]).error, 'Two tiers start at the same quantity');
    assert.equal(rules.cleanTiers([{ min_quantity: 0, unit_price: 300 }]).error, 'Every tier needs a quantity above zero');
    assert.deepEqual(rules.cleanTiers(null).tiers, []);
});

test('the tier price is the lowest tier the quantity reaches', () => {
    const tiers = [{ min_quantity: 10, unit_price: 420 }, { min_quantity: 50, unit_price: 300 }];
    assert.equal(rules.tierPrice(tiers, 5), null);
    assert.equal(rules.tierPrice(tiers, 10), 420);
    assert.equal(rules.tierPrice(tiers, 49), 420);
    assert.equal(rules.tierPrice(tiers, 50), 300);
    assert.equal(rules.tierPrice([], 50), null);
});

test('nothing starts production without an approved sample', () => {
    assert.equal(rules.sampleState(null).can_start, false);
    assert.equal(rules.sampleState({ status: 'requested' }).can_start, false);
    assert.equal(rules.sampleState({ status: 'changes_requested', note: 'Sleeve too short' }).can_start, false);
    assert.match(rules.sampleState({ status: 'changes_requested', note: 'Sleeve too short' }).label, /Sleeve too short/);
    assert.equal(rules.sampleState({ status: 'approved', decided_at: '2026-12-13T10:00:00Z' }).can_start, true);
});

test('a batch can never deliver more than was ordered', () => {
    const request = { quantity: 100 };
    const first = rules.batchState(request, [{ units: 40 }]);
    assert.equal(first.remaining, 60);
    assert.equal(first.complete, false);
    const done = rules.batchState(request, [{ units: 40 }, { units: 60 }]);
    assert.equal(done.remaining, 0);
    assert.equal(done.complete, true);
    assert.equal(rules.batchState(request, [{ units: 140 }]).remaining, 0);
});

test('every unit carries a code built from its request and batch', () => {
    const codes = rules.unitCodes('LUM-BR-ABC123', 2, 3);
    assert.deepEqual(codes, ['LUM-BR-ABC123-B02-001', 'LUM-BR-ABC123-B02-002', 'LUM-BR-ABC123-B02-003']);
    assert.equal(new Set(codes).size, 3);
    assert.deepEqual(rules.unitCodes('LUM-BR-ABC123', 1, 0), []);
});

test('the stage names what the request is actually waiting on', () => {
    const request = { quantity: 10 };
    assert.equal(rules.requestStage(request, null, null, []), 'waiting for a quotation');
    assert.equal(rules.requestStage(request, { status: 'sent' }, null, []), 'waiting for the business to accept');
    assert.equal(rules.requestStage(request, { status: 'accepted' }, null, []), 'waiting for sample approval');
    assert.equal(rules.requestStage(request, { status: 'accepted' }, { status: 'changes_requested' }, []), 'sample changes requested');
    assert.equal(rules.requestStage(request, { status: 'accepted' }, { status: 'approved' }, []), 'ready to produce');
    assert.equal(rules.requestStage(request, { status: 'accepted' }, { status: 'approved' }, [{ units: 4 }]), 'delivering');
    assert.equal(rules.requestStage(request, { status: 'accepted' }, { status: 'approved' }, [{ units: 10 }]), 'delivered');
});

test('a date that arrives as a Date reads as a date, not a weekday', () => {
    assert.equal(rules.dayText(new Date('2027-03-15T00:00:00Z')), '2027-03-15');
    assert.equal(rules.dayText('2027-03-15'), '2027-03-15');
    assert.equal(rules.dayText(null), '');
    assert.match(rules.sampleState({ status: 'approved', decided_at: new Date('2026-12-13T08:00:00Z') }).label, /2026-12-13/);
});

test('a batch is not delivered when it is recorded, and the schema cannot say otherwise', () => {
    // The column used to default to CURRENT_TIMESTAMP, so every new batch carried a
    // delivery time the moment it was written. The count of delivered units comes
    // from the batches themselves, never from that column.
    const request = { quantity: 100 };
    const fresh = rules.batchState(request, [{ units: 40, delivered_at: null }]);
    const stamped = rules.batchState(request, [{ units: 40, delivered_at: '2026-12-18T10:00:00Z' }]);
    assert.equal(fresh.delivered, stamped.delivered);
    assert.equal(fresh.remaining, stamped.remaining);

    const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'backend', 'routes', 'business.js'), 'utf8');
    assert.match(source, /delivered_at DATETIME DEFAULT NULL/);
    assert.equal(/delivered_at DATETIME DEFAULT CURRENT_TIMESTAMP/.test(source), false);
    assert.match(source, /MODIFY COLUMN `delivered_at` DATETIME NULL DEFAULT NULL/);
});
