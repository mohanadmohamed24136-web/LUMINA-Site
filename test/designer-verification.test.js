const test = require('node:test');
const assert = require('node:assert');
const rules = require('../backend/lib/designer-verification');

test('the five states are the five the blueprint names', () => {
    assert.deepEqual(rules.STATES, ['not_verified', 'application_submitted', 'under_review', 'professionally_reviewed', 'verified_designer']);
    assert.equal(rules.label('verified_designer'), 'Verified designer');
    assert.equal(rules.label('nonsense'), 'Not verified');
});

test('a rejection and a verification both need words; the other states do not', () => {
    assert.equal(rules.needsNote('not_verified'), true);
    assert.equal(rules.needsNote('verified_designer'), true);
    assert.equal(rules.needsNote('under_review'), false);
    assert.equal(rules.needsNote('professionally_reviewed'), false);
});

test('identity verification is a separate field that says it is not available', () => {
    assert.equal(rules.IDENTITY.state, 'not_available');
    assert.match(rules.IDENTITY.detail, /licence/);
    const summary = rules.summary(null);
    assert.equal(summary.identity.state, 'not_available');
    assert.equal(summary.state, 'not_verified');
});

test('a re-review date is a year out by default, and a verified designer goes overdue', () => {
    const due = rules.rereviewDate(new Date('2026-12-13T00:00:00Z'));
    assert.equal(due.toISOString().slice(0, 10), '2027-12-13');
    const summary = rules.summary({ state: 'verified_designer', rereview_due_at: '2026-01-01T00:00:00Z' }, '2026-12-13T00:00:00Z');
    assert.equal(summary.rereview_overdue, true);
    assert.equal(summary.badge, 'Verified designer');
});

test('an application needs a statement and one piece, and a piece needs a title or an image', () => {
    const empty = rules.cleanApplication({});
    assert.equal(empty.errors.length, 2);
    const thin = rules.cleanApplication({ statement: 'too short', pieces: [{ note: 'no title' }] });
    assert.equal(thin.errors.length, 2);
    const ok = rules.cleanApplication({
        statement: 'I cut and sew small runs of jersey knitwear in Tanta, mostly tees and light jackets.',
        pieces: [{ title: 'Nightfall tee', image_url: 'https://example.com/tee.jpg' }, { title: '', image_url: '' }],
        link: 'https://instagram.com/example'
    });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.pieces.length, 1);
    assert.equal(ok.pieces[0].title, 'Nightfall tee');
});

test('a link that is not a link is refused', () => {
    const bad = rules.cleanApplication({
        statement: 'I make knitwear to order in a small workshop and have done so for six years now.',
        pieces: [{ title: 'Tee' }],
        link: 'instagram.com/example'
    });
    assert.match(bad.errors[0], /http/);
});

test('a piece cannot exceed the cap, and an under-review application cannot be edited', () => {
    const many = rules.cleanApplication({
        statement: 'I make knitwear to order in a small workshop and have done so for six years now.',
        pieces: Array.from({ length: 9 }, (_, i) => ({ title: 'Piece ' + i }))
    });
    assert.equal(many.pieces.length, rules.MAX_PIECES);
    assert.equal(rules.summary({ state: 'under_review' }).can_apply, false);
    assert.equal(rules.summary({ state: 'not_verified' }).can_apply, true);
});
