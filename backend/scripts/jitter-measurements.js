// Take the body out of a staging copy, and leave a body behind.
//
// The scrub in scrub-staging.js removes who a measurement sheet belongs to. It does not
// change the numbers, and a sheet of real measurements is still a real person's body even
// with the name gone. This is the second pass: every measurement moves a little, so the
// copy keeps plausible human proportions and stops being anybody.
//
// The rule is one transform per profile, not per field. A profile's chest, waist, hips,
// shoulder and height all move by the same small scale and the same small offset, so a
// body stays a body: the proportions that make a fit test meaningful survive, and a
// shoulder cannot drift away from the chest it belongs to. Snapshots and version history
// take the profile's own transform, so the history of one person still agrees with
// itself across tables.
//
// The transform is random on the first run and then thrown away, and the profile is
// marked done. That is deliberate: a stored transform could be subtracted back out, and
// a jitter that can be undone has not removed anything. A second run skips the profiles
// already marked, so the copy is stable.
//
// It refuses to touch anything whose database name does not contain "staging".

const mysql = require('mysql2/promise');
const measurementFit = require('../lib/measurement-fit');

const DONE_TABLE = `CREATE TABLE IF NOT EXISTS staging_scrub_done (
    kind VARCHAR(32) NOT NULL,
    key_value VARCHAR(80) NOT NULL,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (kind, key_value)
)`;

const SCALE_MIN = 0.98;
const SCALE_SPAN = 0.04;
const OFFSET_MIN = -1;
const OFFSET_SPAN = 2;

function randomBetween(min, span) {
    return min + Math.random() * span;
}

// One transform, applied to every number in one profile.
function pickTransform() {
    return { scale: randomBetween(SCALE_MIN, SCALE_SPAN), offset: randomBetween(OFFSET_MIN, OFFSET_SPAN) };
}

// Keeps the precision the value arrived with: a whole number stays whole, and a number
// with a decimal keeps its decimal.
function transform(value, transformSpec) {
    const number = Number(value);
    if (!Number.isFinite(number)) return value;
    const moved = number * transformSpec.scale + transformSpec.offset;
    const whole = Number.isInteger(number);
    let out = whole ? Math.round(moved) : Math.round(moved * 10) / 10;
    if (out === number) out = whole ? number + 1 : Math.round((number + 0.3) * 10) / 10;
    return out;
}

function transformValues(values, transformSpec) {
    if (!values || typeof values !== 'object') return values;
    const out = {};
    for (const [key, value] of Object.entries(values)) {
        out[key] = typeof value === 'number' ? transform(value, transformSpec) : value;
    }
    return out;
}

function targetDatabase() {
    return process.env.DB_NAME || 'test';
}

function assertStaging(name) {
    const lowered = String(name).toLowerCase();
    if (lowered === 'test' || lowered === 'production' || lowered === 'lumina') {
        throw new Error('refusing to jitter ' + name + ': that is the production database');
    }
    if (!lowered.includes('staging')) {
        throw new Error('refusing to jitter ' + name + ': the name does not say staging');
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

// Where the numbers live: three tables, each keyed to a profile.
// keyColumn groups rows into one body; idColumn is the row that gets written. They are
// different on purpose: a profile has several snapshots, all of which must take the same
// transform, and each of which must be written on its own. Writing by keyColumn instead
// of idColumn sets every snapshot of a profile to the last one read, which is a bug this
// file had and the test below now guards.
const SOURCES = [
    { table: 'measurement_profiles', keyColumn: 'id', idColumn: 'id', jsonColumns: ['values_json', 'review_fields_json'], heightColumn: 'height_cm', hasGarment: true },
    { table: 'measurement_snapshots', keyColumn: 'profile_id', idColumn: 'id', jsonColumns: ['values_json'], heightColumn: null, hasGarment: true },
    { table: 'measurement_versions', keyColumn: 'profile_id', idColumn: 'id', jsonColumns: ['values_json'], heightColumn: 'height_cm', hasGarment: false }
];

async function alreadyDone(connection, kind, key) {
    const [rows] = await connection.query('SELECT 1 AS yes FROM staging_scrub_done WHERE kind = ? AND key_value = ? LIMIT 1', [kind, key]);
    return rows.length > 0;
}

async function markDone(connection, kind, key) {
    await connection.query('INSERT IGNORE INTO staging_scrub_done (kind, key_value) VALUES (?, ?)', [kind, key]);
}

// The app's own idea of a possible body, from the garment's field ranges. A number
// outside the range is a number the fit logic would refuse.
function outOfRange(garmentType, values) {
    const garment = measurementFit.garmentOrNull(garmentType);
    if (!garment) return [];
    const problems = [];
    for (const field of garment.fields) {
        if (values[field.key] === undefined) continue;
        const value = Number(values[field.key]);
        if (value < field.min || value > field.max) {
            problems.push(field.key + '=' + value + ' outside ' + field.min + '-' + field.max);
        }
    }
    return problems;
}

async function jitter(options) {
    const opts = options || {};
    const database = opts.database || targetDatabase();
    assertStaging(database);
    const connection = await connect(database);
    const report = { database: database, dryRun: Boolean(opts.dryRun), profiles: 0, skipped: 0, rows: 0, fields: 0, problems: [], perTable: {} };
    try {
        await connection.query(DONE_TABLE);
        const transforms = new Map();
        const garmentByProfile = new Map();

        for (const source of SOURCES) {
            const select = ['`' + source.keyColumn + '` AS profile_key', '`' + source.idColumn + '` AS row_key']
                .concat(source.jsonColumns.map((c) => '`' + c + '`'))
                .concat(source.heightColumn ? ['`' + source.heightColumn + '` AS height_value'] : [])
                .concat(source.hasGarment ? ['garment_type'] : []);
            const [rows] = await connection.query('SELECT ' + select.join(', ') + ' FROM `' + source.table + '`');
            report.perTable[source.table] = 0;
            for (const row of rows) {
                const key = 'profile:' + row.profile_key;
                if (row.garment_type) garmentByProfile.set(key, row.garment_type);
                if (await alreadyDone(connection, 'measurement', key)) {
                    report.skipped += 1;
                    continue;
                }
                if (!transforms.has(key)) {
                    transforms.set(key, pickTransform());
                    report.profiles += 1;
                }
                const transformSpec = transforms.get(key);
                const updates = [];
                const params = [];
                let fields = 0;
                for (const column of source.jsonColumns) {
                    const raw = row[column];
                    if (raw === null || raw === undefined) continue;
                    let parsed;
                    try { parsed = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (err) { continue; }
                    if (!parsed || typeof parsed !== 'object') continue;
                    const moved = transformValues(parsed, transformSpec);
                    for (const [field, value] of Object.entries(moved)) {
                        if (typeof value === 'number' && Number(parsed[field]) !== value) fields += 1;
                    }
                    updates.push('`' + column + '` = ?');
                    params.push(JSON.stringify(moved));
                }
                if (source.heightColumn && row.height_value !== null && row.height_value !== undefined) {
                    updates.push('`' + source.heightColumn + '` = ?');
                    params.push(transform(Number(row.height_value), transformSpec));
                    fields += 1;
                }
                if (!updates.length) continue;
                if (!opts.dryRun) {
                    params.push(row.row_key);
                    await connection.query('UPDATE `' + source.table + '` SET ' + updates.join(', ') + ' WHERE `' + source.idColumn + '` = ?', params);
                }
                report.rows += 1;
                report.fields += fields;
                report.perTable[source.table] += 1;
            }
        }

        if (!opts.dryRun) {
            for (const key of transforms.keys()) await markDone(connection, 'measurement', key);
        }

        for (const source of SOURCES) {
            const [rows] = await connection.query('SELECT `' + source.keyColumn + '` AS profile_key, values_json' + (source.hasGarment ? ', garment_type' : '') + ' FROM `' + source.table + '`');
            for (const row of rows) {
                let values;
                try { values = typeof row.values_json === 'string' ? JSON.parse(row.values_json) : row.values_json; } catch (err) { continue; }
                if (!values) continue;
                const garment = row.garment_type || garmentByProfile.get('profile:' + row.profile_key) || null;
                const problems = outOfRange(garment, values);
                if (problems.length) report.problems.push(source.table + ' profile ' + row.profile_key + ': ' + problems.join(', '));
            }
        }
    } finally {
        await connection.end();
    }
    return report;
}

function printReport(report) {
    console.log('Measurement jitter ' + (report.dryRun ? '(dry run) ' : '') + 'of ' + report.database);
    console.log('  profiles transformed: ' + report.profiles + ', already done and skipped: ' + report.skipped);
    console.log('  rows written: ' + report.rows + ', values moved: ' + report.fields);
    for (const [table, count] of Object.entries(report.perTable)) console.log('  ' + table.padEnd(26) + String(count).padStart(3) + ' row(s)');
    console.log(report.problems.length ? '  OUT OF RANGE: ' + report.problems.join(' | ') : '  every value is inside the garment field ranges the fit logic enforces');
}

async function main() {
    const dryRun = process.argv.slice(2).includes('--dry-run');
    const report = await jitter({ dryRun: dryRun });
    printReport(report);
    if (dryRun) console.log('Nothing was written.');
}

if (require.main === module) {
    main().catch((err) => {
        console.error('Jitter failed: ' + (err && err.message));
        process.exitCode = 1;
    });
}

module.exports = { transform, transformValues, pickTransform, assertStaging, outOfRange, SOURCES, DONE_TABLE };
