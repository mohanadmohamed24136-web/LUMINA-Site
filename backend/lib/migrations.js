// A migration runner, and the version table that makes it safe to run twice.
//
// Why this exists: the schema arrived through guarded ALTERs executed at boot, each
// one written by the route that needed its column. That works and it stays exactly as
// it is until pre-launch, by the owner's decision. What it cannot do is describe a
// change that is not a column: a new table, a backfill, an index, a rename. From now
// on a new schema change is a numbered file in backend/migrations, applied once, and
// recorded in schema_migrations with a checksum so an edited migration is caught
// rather than silently skipped.
//
// The two mechanisms coexist because they do not touch each other: this runner only
// reads and writes schema_migrations, and the boot ALTERs only ever look at their own
// table's columns. A migration must not repeat a column the boot ALTERs add, and the
// runner does not run at boot: it is a command someone runs, on purpose, forward.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERSION_TABLE = `CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(20) NOT NULL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    checksum CHAR(64) NOT NULL,
    statements INT NOT NULL DEFAULT 0,
    duration_ms INT NOT NULL DEFAULT 0,
    applied_at DATETIME NOT NULL
)`;

function checksum(text) {
    return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

// A migration file is <version>_<name>.sql. The version sorts as a number so 010 comes
// after 009, and a duplicate version is an error rather than a coin toss.
function loadMigrations(dir) {
    const root = dir || path.join(__dirname, '..', 'migrations');
    if (!fs.existsSync(root)) return [];
    const files = fs.readdirSync(root).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
    const seen = new Map();
    const migrations = [];
    for (const file of files) {
        const match = /^(\d{3})_(.+)\.sql$/.exec(file);
        const version = match[1];
        if (seen.has(version)) {
            throw new Error('Two migrations share version ' + version + ': ' + seen.get(version) + ' and ' + file);
        }
        seen.set(version, file);
        const sql = fs.readFileSync(path.join(root, file), 'utf8');
        migrations.push({
            version: version,
            name: match[2].replace(/\.sql$/, ''),
            file: file,
            sql: sql,
            checksum: checksum(sql)
        });
    }
    return migrations.sort((a, b) => Number(a.version) - Number(b.version));
}

// Statements are separated by a semicolon at the end of a line. Comments are stripped
// so a header cannot end up looking like a statement.
function statementsOf(sql) {
    const withoutComments = String(sql)
        .split('\n')
        .filter((line) => !/^\s*--/.test(line))
        .join('\n');
    return withoutComments
        .split(/;\s*(?:\n|$)/)
        .map((s) => s.trim())
        .filter(Boolean);
}

// What is left to do, given what the table says has been done. An applied migration
// whose file has changed is a hard stop: the database is not what the file says it is.
function plan(migrations, applied) {
    const done = new Map((applied || []).map((row) => [String(row.version), row]));
    const pending = [];
    const changed = [];
    for (const migration of migrations) {
        const record = done.get(migration.version);
        if (!record) {
            pending.push(migration);
            continue;
        }
        if (record.checksum && record.checksum !== migration.checksum) {
            changed.push(migration);
        }
    }
    return { pending: pending, changed: changed };
}

async function appliedMigrations(connection) {
    await connection.query(VERSION_TABLE);
    const [rows] = await connection.query('SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version ASC');
    return rows;
}

// Applies what is pending. One statement at a time, recorded after each migration
// finishes; TiDB commits DDL on its own, so a migration that dies half way is resumed
// by running the command again rather than being rolled back. Every migration is
// therefore written to be safe to run twice.
async function runMigrations(options) {
    const opts = options || {};
    const pool = opts.pool;
    if (!pool) throw new Error('runMigrations needs a pool');
    const log = opts.logger || function () {};
    const migrations = loadMigrations(opts.dir);
    const connection = await pool.getConnection();
    const applied = [];
    try {
        const done = await appliedMigrations(connection);
        const planResult = plan(migrations, done);
        if (planResult.changed.length) {
            throw new Error(
                'These migrations changed after they were applied, so the database no longer matches the file: ' +
                planResult.changed.map((m) => m.file).join(', ')
            );
        }
        if (!planResult.pending.length) {
            log('Nothing to apply. ' + done.length + ' migration(s) already recorded.');
            return { applied: [], skipped: done.length, pending: 0 };
        }
        if (opts.dryRun) {
            log('Dry run: ' + planResult.pending.length + ' migration(s) would be applied: ' +
                planResult.pending.map((m) => m.file).join(', '));
            return { applied: [], skipped: done.length, pending: planResult.pending.length, dryRun: true };
        }
        for (const migration of planResult.pending) {
            const started = Date.now();
            const statements = statementsOf(migration.sql);
            for (const statement of statements) {
                await connection.query(statement);
            }
            const duration = Date.now() - started;
            await connection.query(
                'INSERT INTO schema_migrations (version, name, checksum, statements, duration_ms, applied_at) VALUES (?, ?, ?, ?, ?, NOW())',
                [migration.version, migration.name, migration.checksum, statements.length, duration]
            );
            applied.push({ version: migration.version, name: migration.name, statements: statements.length, duration_ms: duration });
            log('Applied ' + migration.file + ' (' + statements.length + ' statement(s), ' + duration + 'ms)');
        }
        return { applied: applied, skipped: done.length, pending: 0 };
    } finally {
        connection.release();
    }
}

module.exports = { VERSION_TABLE, checksum, loadMigrations, statementsOf, plan, appliedMigrations, runMigrations };
