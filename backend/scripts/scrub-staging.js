// Take the customer out of a staging copy, and leave the shape behind.
//
// A staging database restored from production holds real people: names, emails, phones,
// shipping addresses, chat messages, password hashes. That data then lives in a second
// place, outside the privacy policy's description and outside the retention job, which
// only ever cleans production. This replaces every one of those values with an invented
// one and touches nothing else, so the copy stays useful for migrations and for testing
// the cron and the rollup.
//
// What it preserves on purpose:
//   - every row, every primary key and every foreign key, so the order -> item ->
//     transaction -> user links are the ones production has;
//   - statuses, stages, amounts, dates and JSON structures;
//   - the same original value maps to the same invented value everywhere, so an email
//     in orders still finds the user it belongs to.
//
// What it does NOT change, and why that is a choice rather than an oversight: the body
// measurement numbers. They are the shapes that make staging worth having for the fit
// and size logic, and after this they belong to no identity at all. If those should be
// perturbed as well, that is a second pass and a decision, not a default.
//
// Safety: it refuses to run against a database whose name does not contain "staging",
// and it refuses outright if the name is "test" (production). It only ever writes.

const crypto = require('crypto');
const mysql = require('mysql2/promise');

const KINDS = ['email', 'phone', 'person', 'address', 'text', 'password', 'clear', 'point'];

// Every column that holds something about a person, by table. Business names (products,
// materials, workshops, partners) are deliberately absent: they are the shop's data, not
// a customer's.
const RULES = {
    users: { username: 'person', email: 'email', password: 'password', photo: 'clear', bio: 'clear', address: 'address', latitude: 'point', longitude: 'point', verificationToken: 'clear', phone: 'phone', resetToken: 'clear', resetTokenExpires: 'clear' },
    orders: { user_email: 'email', shipping_name: 'person', shipping_phone: 'phone', shipping_address: 'address', customer_note: 'text', payment_note: 'text' },
    transactions: { user_email: 'email' },
    notifications: { user_email: 'email', designer_email: 'email', message: 'text' },
    chat_messages: { sender_email: 'email', body: 'text' },
    chat_message_alerts: { recipient_email: 'email' },
    conversations: { customer_email: 'email', designer_email: 'email' },
    cart_items: { user_email: 'email' },
    favorites: { user_email: 'email' },
    gallery_pieces: { customer_email: 'email' },
    feedbacks: { user_email: 'email', user_name: 'person', comment: 'text' },
    fit_cases: { user_email: 'email', reason: 'text' },
    ai_generations: { user_email: 'email' },
    design_specs: { designer_email: 'email' },
    design_spec_approvals: { user_email: 'email' },
    design_spec_versions: { note: 'text' },
    design_spec_feasibility: { note: 'text' },
    designer_capacity: { designer_email: 'email' },
    designer_verifications: { designer_email: 'email', decision_note: 'text' },
    designer_verification_pieces: { designer_email: 'email', note: 'text' },
    measurement_feedback: { user_email: 'email', note: 'text' },
    measurement_field_marks: { note: 'text' },
    measurement_profiles: { user_email: 'email', reviewer_email: 'email', review_note: 'text' },
    measurement_snapshots: { user_email: 'email', reviewer_email: 'email' },
    occasion_groups: { organiser_email: 'email' },
    occasion_members: { email: 'email', display_name: 'person', approval_note: 'text' },
    occasion_proposals: { designer_email: 'email' },
    occasion_quotations: { note: 'text' },
    quotations: { designer_email: 'email', customer_email: 'email' },
    quotation_revisions: { note: 'text' },
    order_agreements: { designer_email: 'email' },
    order_items: { designerEmail: 'email' },
    order_stage_events: { actor_email: 'email', note: 'text' },
    order_cancel_requests: { user_email: 'email', reason: 'text', decision_note: 'text' },
    order_cancellations: { reason: 'text' },
    order_estimates: { reason: 'text' },
    order_substitutions: { comparison_note: 'text', reason: 'text', decision_note: 'text' },
    order_workshop_assignments: { note: 'text' },
    order_cancel_requests: { user_email: 'email', reason: 'text', decision_note: 'text' },
    business_accounts: { owner_email: 'email', contact_name: 'person', contact_phone: 'phone', address: 'address' },
    business_batches: { note: 'text' },
    business_quotations: { note: 'text' },
    business_samples: { note: 'text' },
    circular_events: { actor_email: 'email', note: 'text' },
    circular_requests: { user_email: 'email', designer_email: 'email', reason: 'text', quote_note: 'text', work_note: 'text' },
    products: { designerEmail: 'email', phone: 'phone' },
    suppliers: { contact_name: 'person', phone: 'phone', email: 'email', address: 'address', reliability_note: 'text', notes: 'text' },
    production_partners: { contact_phones: 'phone', contact_other: 'text', capacity_recorded_by: 'person', research_note: 'text', verification_note: 'text', capacity_source: 'text', source_note: 'text' },
    garment_checks: { note: 'text' },
    materials: { care_notes: 'text', notes: 'text' },
    supplier_prices: { note: 'text' },
    event_log: { subject: 'text', actor: 'text' },
    retention_runs: {},
    jobs: {}
};

const INVENTED_EMAIL_DOMAIN = 'example.invalid';
const INVENTED_ADDRESS = '1 Example Street, Cairo';
const INVENTED_TEXT = 'Staging placeholder text, invented for this copy.';
const INVENTED_PASSWORD = 'staging-not-a-real-password';

function targetDatabase() {
    return process.env.DB_NAME || 'test';
}

function assertStaging(name) {
    const lowered = String(name).toLowerCase();
    if (lowered === 'test' || lowered === 'production' || lowered === 'lumina') {
        throw new Error('refusing to scrub ' + name + ': that is the production database');
    }
    if (!lowered.includes('staging')) {
        throw new Error('refusing to scrub ' + name + ': the name does not say staging');
    }
}

async function connect(database) {
    const useSsl = process.env.NODE_ENV === 'production' || String(process.env.DB_SSL || '').toLowerCase() === 'true';
    return mysql.createConnection({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 4000),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: database,
        connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS || 15000),
        ...(useSsl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: false } } : {})
    });
}

// One invented value per distinct original, the same everywhere, and stable if the
// scrub runs twice: a value that is already invented is left alone.
function makeMapper(kind) {
    const seen = new Map();
    let next = 0;
    return function map(original) {
        const key = String(original);
        if (seen.has(key)) return seen.get(key);
        if (kind === 'email' && /@example\.invalid$/i.test(key)) {
            seen.set(key, key);
            return key;
        }
        next += 1;
        let invented;
        if (kind === 'email') invented = 'person' + next + '@' + INVENTED_EMAIL_DOMAIN;
        else if (kind === 'phone') invented = '+2000000' + String(10000 + next);
        else if (kind === 'person') invented = 'Person ' + next;
        else invented = INVENTED_ADDRESS;
        seen.set(key, invented);
        return invented;
    };
}

async function columnsOf(connection, database) {
    const [rows] = await connection.query(
        'SELECT table_name AS t, column_name AS c, data_type AS d FROM information_schema.columns WHERE table_schema = ?',
        [database]
    );
    const byTable = new Map();
    for (const row of rows) {
        const table = row.t || row.TABLE_NAME;
        const column = row.c || row.COLUMN_NAME;
        const type = String(row.d || row.DATA_TYPE || '').toLowerCase();
        if (!byTable.has(table)) byTable.set(table, new Map());
        byTable.get(table).set(column, type);
    }
    return byTable;
}

async function tableCounts(connection) {
    const [tables] = await connection.query('SHOW TABLES');
    const key = Object.keys(tables[0] || {})[0];
    const out = {};
    for (const row of tables) {
        const name = row[key];
        const [counted] = await connection.query('SELECT COUNT(*) AS n FROM `' + name + '`');
        out[name] = Number(counted[0].n);
    }
    return out;
}

async function scrub(options) {
    const opts = options || {};
    const database = opts.database || targetDatabase();
    assertStaging(database);
    const connection = await connect(database);
    const report = { database: database, dryRun: Boolean(opts.dryRun), changes: [], before: {}, after: {} };
    try {
        const columns = await columnsOf(connection, database);
        report.before = await tableCounts(connection);
        const passwordHash = opts.dryRun ? '(not computed)' : require('bcryptjs').hashSync(INVENTED_PASSWORD, 10);
        const mappers = { email: makeMapper('email'), phone: makeMapper('phone'), person: makeMapper('person') };

        for (const [table, rules] of Object.entries(RULES)) {
            if (!columns.has(table)) continue;
            const tableColumns = columns.get(table);
            for (const [column, kind] of Object.entries(rules)) {
                if (!tableColumns.has(column)) continue;
                if (!KINDS.includes(kind)) throw new Error('unknown kind ' + kind + ' for ' + table + '.' + column);
                const [values] = await connection.query(
                    'SELECT DISTINCT `' + column + '` AS v FROM `' + table + '` WHERE `' + column + '` IS NOT NULL'
                );
                if (!values.length) {
                    report.changes.push({ table: table, column: column, kind: kind, rows: 0 });
                    continue;
                }
                if (opts.dryRun) {
                    report.changes.push({ table: table, column: column, kind: kind, rows: values.length });
                    continue;
                }
                let touched = 0;
                for (const row of values) {
                    const original = row.v;
                    let replacement;
                    if (kind === 'email') replacement = mappers.email(original);
                    else if (kind === 'phone') replacement = mappers.phone(original);
                    else if (kind === 'person') replacement = mappers.person(original);
                    else if (kind === 'address') replacement = INVENTED_ADDRESS;
                    else if (kind === 'text') replacement = INVENTED_TEXT;
                    else if (kind === 'password') replacement = passwordHash;
                    else if (kind === 'point') replacement = 0;
                    else if (kind === 'clear') replacement = null;
                    const [result] = await connection.query(
                        'UPDATE `' + table + '` SET `' + column + '` = ? WHERE `' + column + '` = ?',
                        [replacement, original]
                    );
                    touched += Number(result.affectedRows) || 0;
                }
                report.changes.push({ table: table, column: column, kind: kind, rows: touched });
            }
        }
        report.after = await tableCounts(connection);
    } finally {
        await connection.end();
    }
    return report;
}

function printReport(report) {
    console.log('Scrub ' + (report.dryRun ? '(dry run) ' : '') + 'of ' + report.database);
    let total = 0;
    for (const change of report.changes) {
        if (!change.rows) continue;
        total += change.rows;
        console.log('  ' + (change.table + '.' + change.column).padEnd(46) + change.kind.padEnd(9) + String(change.rows).padStart(4) + ' row(s)');
    }
    console.log('  ' + String(total) + ' value(s) ' + (report.dryRun ? 'would be replaced' : 'replaced'));
    const tables = Object.keys(report.before);
    let lost = 0;
    for (const table of tables) {
        if (report.before[table] !== report.after[table]) {
            lost += 1;
            console.log('  ROW COUNT CHANGED: ' + table + ' ' + report.before[table] + ' -> ' + report.after[table]);
        }
    }
    console.log('  tables: ' + tables.length + ', row counts unchanged: ' + (lost === 0 ? 'yes' : 'NO (' + lost + ' changed)'));
}

async function main() {
    const args = process.argv.slice(2);
    const dryRun = args.includes('--dry-run');
    const report = await scrub({ dryRun: dryRun });
    printReport(report);
    if (dryRun) console.log('Nothing was written.');
}

if (require.main === module) {
    main().catch((err) => {
        console.error('Scrub failed: ' + (err && err.message));
        process.exitCode = 1;
    });
}

module.exports = { RULES, KINDS, assertStaging, makeMapper, scrub, INVENTED_EMAIL_DOMAIN, INVENTED_ADDRESS };
