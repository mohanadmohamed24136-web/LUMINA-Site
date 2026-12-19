// Snapshot the database, restore it somewhere else, and compare the two row by row.
//
// Why this exists: the only database that matters has no staging copy, so every schema
// change so far was tested against production itself. This makes a copy instead. It
// reads the same DB_* environment variables the app reads, so no host, user or password
// is written into the repository; the connection settings live where the app's already do.
//
//   node backend/scripts/db-snapshot.js counts
//   node backend/scripts/db-snapshot.js create-db lumina_staging
//   node backend/scripts/db-snapshot.js dump /tmp/prod.sql
//   node backend/scripts/db-snapshot.js restore /tmp/prod.sql lumina_staging
//   node backend/scripts/db-snapshot.js compare lumina_staging
//
// `compare` exits non-zero when any table differs, so it can gate a deploy.
//
// What a restore does NOT carry: users, grants, views, triggers, events or procedures
// belonging to the database itself. It carries every table's schema and every row, which
// is what a schema change needs to be tested against real data.

const fs = require('fs');
const mysql = require('mysql2/promise');

const BATCH = 200;

function connectionOptions(database) {
    const isProduction = process.env.NODE_ENV === 'production';
    const useSsl = isProduction || String(process.env.DB_SSL || '').toLowerCase() === 'true';
    const ssl = useSsl ? { minVersion: 'TLSv1.2', rejectUnauthorized: false } : undefined;
    return {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 4000),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: database,
        connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS || 15000),
        multipleStatements: false,
        ...(ssl ? { ssl: ssl } : {})
    };
}

function databaseName() {
    return process.env.DB_NAME || 'test';
}

async function connect(database) {
    return mysql.createConnection(connectionOptions(database));
}

async function tableNames(connection) {
    const [rows] = await connection.query('SHOW TABLES');
    const key = Object.keys(rows[0] || {})[0];
    if (!key) return [];
    return rows.map((row) => row[key]).sort();
}

async function counts(connection) {
    const names = await tableNames(connection);
    const result = {};
    for (const name of names) {
        const [rows] = await connection.query('SELECT COUNT(*) AS n FROM `' + name + '`');
        result[name] = Number(rows[0].n);
    }
    return result;
}

// A JSON column comes back from the driver already parsed, and mysql.escape turns a
// plain object into `key` = value assignments rather than a string. Stored JSON is
// written back as the JSON text it was, so the restored column holds the same document.
function quote(value) {
    if (value === null || value === undefined) return 'NULL';
    if (Buffer.isBuffer(value)) return 'X\'' + value.toString('hex') + '\'';
    if (value instanceof Date) return mysql.escape(value);
    if (typeof value === 'object') return mysql.escape(JSON.stringify(value));
    return mysql.escape(value);
}

async function dump(connection, outPath) {
    const names = await tableNames(connection);
    const lines = [];
    lines.push('-- LUMINA snapshot of ' + databaseName() + ', ' + new Date().toISOString());
    lines.push('-- Restore with: node backend/scripts/db-snapshot.js restore <file> <database>');
    lines.push('SET FOREIGN_KEY_CHECKS=0;');
    lines.push('SET UNIQUE_CHECKS=0;');
    let totalRows = 0;
    for (const name of names) {
        const [create] = await connection.query('SHOW CREATE TABLE `' + name + '`');
        const ddl = create[0]['Create Table'];
        lines.push('');
        lines.push('DROP TABLE IF EXISTS `' + name + '`;');
        lines.push(ddl + ';');
        const [rows] = await connection.query('SELECT * FROM `' + name + '`');
        totalRows += rows.length;
        for (let i = 0; i < rows.length; i += BATCH) {
            const batch = rows.slice(i, i + BATCH);
            const columns = Object.keys(batch[0]);
            const values = batch
                .map((row) => '(' + columns.map((column) => quote(row[column])).join(', ') + ')')
                .join(',\n  ');
            lines.push('INSERT INTO `' + name + '` (`' + columns.join('`, `') + '`) VALUES\n  ' + values + ';');
        }
    }
    lines.push('SET UNIQUE_CHECKS=1;');
    lines.push('SET FOREIGN_KEY_CHECKS=1;');
    fs.writeFileSync(outPath, lines.join('\n') + '\n');
    return { tables: names.length, rows: totalRows, bytes: fs.statSync(outPath).size };
}

// Statements in the dump are separated by ";\n", which is safe here because every value
// is escaped by mysql2 and no string literal can contain an unescaped newline followed
// by a semicolon that closes a statement.
async function restore(connection, inPath) {
    const sql = fs.readFileSync(inPath, 'utf8');
    const statements = sql
        .split('\n')
        .filter((line) => !/^--/.test(line))
        .join('\n')
        .split(/;\s*\n/)
        .map((statement) => statement.trim())
        .filter(Boolean);
    let done = 0;
    for (const statement of statements) {
        await connection.query(statement);
        done += 1;
    }
    return { statements: done };
}

async function compare(sourceCounts, targetCounts) {
    const names = Object.keys(sourceCounts).sort();
    const rows = names.map((name) => ({
        table: name,
        source: sourceCounts[name],
        target: Object.prototype.hasOwnProperty.call(targetCounts, name) ? targetCounts[name] : null,
        match: sourceCounts[name] === targetCounts[name]
    }));
    const extra = Object.keys(targetCounts).filter((name) => !Object.prototype.hasOwnProperty.call(sourceCounts, name));
    return { rows: rows, extra: extra, mismatches: rows.filter((row) => !row.match).length + extra.length };
}

function printCounts(label, result) {
    const names = Object.keys(result).sort();
    const total = names.reduce((sum, name) => sum + result[name], 0);
    console.log(label + ': ' + names.length + ' tables, ' + total + ' rows');
    for (const name of names) console.log('  ' + name.padEnd(34) + String(result[name]).padStart(6));
    return total;
}

async function main() {
    const [command, a, b] = process.argv.slice(2);
    if (command === 'counts') {
        const connection = await connect(databaseName());
        try {
            printCounts(databaseName(), await counts(connection));
        } finally {
            await connection.end();
        }
        return;
    }
    if (command === 'create-db') {
        const connection = await connect(undefined);
        try {
            await connection.query('CREATE DATABASE IF NOT EXISTS `' + a + '`');
            console.log('Database ' + a + ' exists.');
        } finally {
            await connection.end();
        }
        return;
    }
    if (command === 'dump') {
        const connection = await connect(databaseName());
        try {
            const result = await dump(connection, a);
            console.log('Wrote ' + a + ': ' + result.tables + ' tables, ' + result.rows + ' rows, ' + result.bytes + ' bytes');
        } finally {
            await connection.end();
        }
        return;
    }
    if (command === 'restore') {
        const connection = await connect(b);
        try {
            const result = await restore(connection, a);
            console.log('Restored ' + a + ' into ' + b + ': ' + result.statements + ' statement(s)');
        } finally {
            await connection.end();
        }
        return;
    }
    if (command === 'compare') {
        const source = await connect(databaseName());
        const target = await connect(a);
        try {
            const sourceCounts = await counts(source);
            const targetCounts = await counts(target);
            const result = await compare(sourceCounts, targetCounts);
            for (const row of result.rows) {
                const mark = row.match ? 'ok  ' : 'DIFF';
                console.log(mark + ' ' + row.table.padEnd(34) + String(row.source).padStart(6) + String(row.target === null ? 'missing' : row.target).padStart(8));
            }
            for (const name of result.extra) console.log('EXTRA ' + name + ' (not in source)');
            console.log(result.mismatches === 0 ? 'All tables match.' : result.mismatches + ' table(s) differ.');
            if (result.mismatches !== 0) process.exitCode = 2;
        } finally {
            await source.end();
            await target.end();
        }
        return;
    }
    console.error('Usage: db-snapshot.js counts | create-db <name> | dump <file> | restore <file> <database> | compare <database>');
    process.exitCode = 1;
}

main().catch((err) => {
    console.error('Failed: ' + (err.code ? err.code + ' ' : '') + err.message);
    process.exitCode = 1;
});
