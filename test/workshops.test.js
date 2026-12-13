const test = require('node:test');
const assert = require('node:assert');
const { SEED } = require('../backend/lib/workshops');

test('every seeded workshop has a name and a way to reach it, or says it has none', () => {
    assert.equal(SEED.length, 16);
    for (const partner of SEED) {
        assert.ok(partner.business_name && partner.business_name.trim().length > 0);
        assert.ok(partner.source_url, partner.business_name + ' has no source');
        // A listing with no phone is allowed, but it must be a known state, not a blank.
        const hasPhone = !!(partner.contact_phones && String(partner.contact_phones).trim());
        const noPhoneAcknowledged = /no phone|no telephone/i.test(String(partner.source_note || ''));
        assert.ok(hasPhone || noPhoneAcknowledged, partner.business_name + ' has neither a phone nor a note saying so');
    }
});

test('the researched shortlist arrives unverified, and no price is invented', () => {
    for (const partner of SEED) {
        assert.ok(!('verification_state' in partner));
        assert.match(String(partner.pricing_note), /Not published|wholesale at factory price/);
    }
});

test('the first workshop is the one the research put first', () => {
    assert.equal(SEED[0].business_name, 'Foru print home');
    assert.match(SEED[0].contact_phones, /01551189799/);
});
