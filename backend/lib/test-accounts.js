// Accounts that exist to run checks, not to sell clothes. They belong in the admin
// console and nowhere a customer or a judge can see them: the public designer list
// showed "Studio Test" with the bio "Test studio account used for verification runs",
// which is honest internally and wrong on a storefront.
//
// The test is on the address, because that is what we control when an account is made
// for a run: reserved example domains, the disposable inboxes the QA signups use, and
// the qa/test prefixes.
const TEST_DOMAINS = [
    'lumina-studio.example',
    'example.com',
    'example.org',
    'euploading.com',
    'guerrillamail.com',
    'guerrillamailblock.com',
    'sharklasers.com',
    'mailinator.com',
    'yopmail.com',
    'tempmail.com',
    '10minutemail.com',
    'mail.tm'
];

function isTestEmail(email) {
    const value = String(email || '').toLowerCase().trim();
    if (!value || value.indexOf('@') === -1) return false;
    const domain = value.split('@').pop();
    if (TEST_DOMAINS.includes(domain)) return true;
    if (domain.endsWith('.example') || domain.endsWith('.invalid') || domain.endsWith('.test')) return true;
    const local = value.split('@')[0];
    // The separator matters: "qatar.styles" starts with qa and "testimony" with test,
    // and neither is an account we made for a run.
    return /^(qa|test)([._-]|\d|$)/.test(local);
}

module.exports = { isTestEmail, TEST_DOMAINS };
