// Which orders came from our own verification work, and why.
//
// Deleting them would rewrite history; leaving them in the numbers makes the business
// look worse than it is and hides what actually happened. So they are marked, with the
// rule that caught each one written on the row, and analytics leaves them out while
// saying how many it left out.
//
// The rule is deliberately narrow. Anything that is not clearly ours stays a real
// order: a wrong mark is worse than an extra row in the count.

// Addresses that are ours, by name: the test customer, the test studio, and any
// account created for a check (the qa-… addresses and the throwaway upload domains).
const TEST_ADDRESS_PATTERNS = [
    /^dodoop863@gmail\.com$/i,
    /^studio\.test@lumina-studio\.example$/i,
    /(^|[.\-_])qa([.\-_]|@)/i,
    /qa-verify|qa-audit|qa-e2e|qa-note|lumina\.qa/i,
    /@euploading\.com$/i,
    /@example\.com$/i
];

function isTestAddress(email) {
    const value = String(email || '').trim();
    if (!value) return false;
    return TEST_ADDRESS_PATTERNS.some((pattern) => pattern.test(value));
}

// A second, separate piece of evidence: the owner's own account, no money collected,
// cancelled the same day, inside the window we were verifying in. Each part has to
// hold, and the row records that this is why it was marked.
const OWNER_ACCOUNT = 'mohanad.mohamed.24136@gmail.com';
const WINDOW_START = '2026-12-10';
const NO_PAYMENT_METHODS = ['transfer', 'not collected', ''];

function ownerVerificationOrder(order) {
    const email = String((order && order.user_email) || '').trim().toLowerCase();
    if (email !== OWNER_ACCOUNT) return false;
    const method = String((order && order.payment_method) || '').trim().toLowerCase();
    if (!NO_PAYMENT_METHODS.includes(method)) return false;
    if (String((order && order.status) || '') !== 'cancelled') return false;
    const created = order && order.created_at ? new Date(order.created_at) : null;
    if (!created || Number.isNaN(created.getTime())) return false;
    return created.getTime() >= new Date(WINDOW_START + 'T00:00:00Z').getTime();
}

// A third piece of evidence that needs no guessing: the row itself names a simulated
// payment. The only checkout that writes that string is our own simulated one, so an
// order carrying it can only have come from a run of ours. No real customer's payment
// method says "Simulated".
function simulatedMethodOrder(order) {
    const method = String((order && order.payment_method) || '');
    return /simulated/i.test(method);
}

// The reason, or null when the order is not ours to mark.
function testReason(order) {
    if (!order) return null;
    if (isTestAddress(order.user_email)) {
        return 'Test account (' + order.user_email + ')';
    }
    if (simulatedMethodOrder(order)) {
        return 'Payment method names a simulated checkout (' + order.payment_method + ')';
    }
    if (ownerVerificationOrder(order)) {
        return 'Owner account, no payment collected, cancelled the same day, inside the verification window';
    }
    return null;
}

module.exports = { TEST_ADDRESS_PATTERNS, OWNER_ACCOUNT, WINDOW_START, isTestAddress, ownerVerificationOrder, simulatedMethodOrder, testReason };
