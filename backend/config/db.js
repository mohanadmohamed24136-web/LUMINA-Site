require('dotenv').config();
const mysql = require('mysql2/promise');

const DB_HOST = process.env.DB_HOST;
const DB_PORT = Number(process.env.DB_PORT || 4000);
const DB_NAME = process.env.DB_NAME || 'test';
const isProduction = process.env.NODE_ENV === 'production';

// In production the connection is exactly the one the deployment that served data
// before this change used: TLS on, TLSv1.2, no certificate checking. DB_SSL is
// ignored there, so a missing or wrong value cannot change what production does.
// Outside production TLS stays opt-in, so a plain local MySQL still connects.
const useSsl = isProduction || String(process.env.DB_SSL || '').toLowerCase() === 'true';
const verifySsl = isProduction ? false : String(process.env.DB_SSL_VERIFY || '').toLowerCase() === 'true';
const ssl = useSsl ? { minVersion: 'TLSv1.2', rejectUnauthorized: verifySsl } : undefined;

// What this process is dialling, never including the password. A wrong host or
// port is the first thing to check when the database times out: TiDB Cloud
// listens on 4000, a normal MySQL on 3306 (set DB_PORT for that).
console.log(
    `Database target: host=${DB_HOST || '(DB_HOST not set)'} port=${DB_PORT} db=${DB_NAME} ` +
    `tls=${useSsl ? `on (verify=${verifySsl}${isProduction ? ', forced in production' : ''})` : 'off'}`
);

const pool = mysql.createPool({
    host: DB_HOST,
    port: DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    // Fail in seconds rather than hanging until the platform kills the request.
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS || 8000),
    ...(ssl ? { ssl } : {})
});

module.exports = pool;
