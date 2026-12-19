// The migration runner: ordering, checksums, and the promise that running it twice
// does nothing the second time.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const migrations = require('../backend/lib/migrations');

function tempDir(files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumina-mig-'));
    for (const [name, body] of Object.entries(files)) {
        fs.writeFileSync(path.join(dir, name), body, 'utf8');
    }
    return dir;
}

function fakePool() {
    const state = { queries: [], applied: [] };
    const connection = {
        query: async (sql, params) => {
            state.queries.push({ sql: String(sql), params: params || null });
            if (/FROM schema_migrations/.test(String(sql))) return [state.applied];
            return [{ affectedRows: 1 }];
        },
        release: () => { state.released = true; }
    };
    return {
        state: state,
        getConnection: async () => connection
    };
}

test('migrations are read in numeric order, not alphabetical', () => {
    const dir = tempDir({
        '002_second.sql': 'SELECT 2;',
        '010_tenth.sql': 'SELECT 10;',
        '001_first.sql': 'SELECT 1;'
    });
    const list = migrations.loadMigrations(dir);
    assert.deepEqual(list.map((m) => m.version), ['001', '002', '010']);
    assert.equal(list[0].name, 'first');
});

test('two files with the same version stop the run rather than picking one', () => {
    const dir = tempDir({ '001_a.sql': 'SELECT 1;', '001_b.sql': 'SELECT 2;' });
    assert.throws(() => migrations.loadMigrations(dir), /share version 001/);
});

test('a file with no statements is still a migration, and comments are not statements', () => {
    assert.deepEqual(migrations.statementsOf('-- only a comment\n'), []);
    assert.equal(migrations.statementsOf('CREATE TABLE a (id INT);\nCREATE INDEX b ON a (id);\n').length, 2);
});

test('a migration that changed after it was applied is a hard stop', () => {
    const dir = tempDir({ '001_first.sql': 'SELECT 1;' });
    const list = migrations.loadMigrations(dir);
    const applied = [{ version: '001', checksum: 'not-the-same', name: 'first' }];
    const result = migrations.plan(list, applied);
    assert.equal(result.pending.length, 0);
    assert.equal(result.changed.length, 1);
});

test('only the migrations that are not recorded are pending', () => {
    const dir = tempDir({ '001_first.sql': 'SELECT 1;', '002_second.sql': 'SELECT 2;' });
    const list = migrations.loadMigrations(dir);
    const result = migrations.plan(list, [{ version: '001', checksum: list[0].checksum }]);
    assert.deepEqual(result.pending.map((m) => m.version), ['002']);
    assert.equal(result.changed.length, 0);
});

test('a dry run applies nothing and records nothing', async () => {
    const dir = tempDir({ '001_first.sql': 'CREATE TABLE a (id INT);' });
    const pool = fakePool();
    const result = await migrations.runMigrations({ pool: pool, dir: dir, dryRun: true, logger: () => {} });
    assert.equal(result.dryRun, true);
    assert.equal(result.pending, 1);
    const writes = pool.state.queries.filter((q) => /CREATE TABLE a/.test(q.sql) || /INSERT INTO schema_migrations/.test(q.sql));
    assert.equal(writes.length, 0);
});

test('running it forward applies each statement and records the migration once', async () => {
    const dir = tempDir({ '001_first.sql': 'CREATE TABLE a (id INT);\nCREATE INDEX b ON a (id);' });
    const pool = fakePool();
    const result = await migrations.runMigrations({ pool: pool, dir: dir, logger: () => {} });
    assert.equal(result.applied.length, 1);
    assert.equal(result.applied[0].statements, 2);
    const creates = pool.state.queries.filter((q) => /CREATE TABLE a|CREATE INDEX b/.test(q.sql));
    assert.equal(creates.length, 2);
    const records = pool.state.queries.filter((q) => /INSERT INTO schema_migrations/.test(q.sql));
    assert.equal(records.length, 1);
    assert.equal(records[0].params[0], '001');
    assert.ok(pool.state.released, 'the connection goes back to the pool');
});

test('a second run with everything recorded does nothing at all', async () => {
    const dir = tempDir({ '001_first.sql': 'CREATE TABLE a (id INT);' });
    const list = migrations.loadMigrations(dir);
    const pool = fakePool();
    pool.state.applied = [{ version: '001', checksum: list[0].checksum, name: 'first' }];
    const result = await migrations.runMigrations({ pool: pool, dir: dir, logger: () => {} });
    assert.equal(result.applied.length, 0);
    assert.equal(result.skipped, 1);
    assert.equal(pool.state.queries.filter((q) => /CREATE TABLE a/.test(q.sql)).length, 0);
});

test('the version table is created before anything is read from it', async () => {
    const dir = tempDir({ '001_first.sql': 'SELECT 1;' });
    const pool = fakePool();
    await migrations.runMigrations({ pool: pool, dir: dir, dryRun: true, logger: () => {} });
    assert.match(pool.state.queries[0].sql, /CREATE TABLE IF NOT EXISTS schema_migrations/);
});

test('the repository ships at least one real migration', () => {
    const list = migrations.loadMigrations(path.join(__dirname, '..', 'backend', 'migrations'));
    assert.ok(list.length >= 1);
    assert.equal(list[0].version, '001');
});
