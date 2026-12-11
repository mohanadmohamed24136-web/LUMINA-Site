require('dotenv').config();
const mysql = require('mysql2/promise');

const DB_HOST = process.env.DB_HOST;
const DB_PORT = Number(process.env.DB_PORT || 3306);
const DB_NAME = process.env.DB_NAME || 'test';

// TLS is opt-in. A managed MySQL (TiDB Cloud, PlanetScale and the like) wants it
// and needs DB_SSL=true; a plain MySQL on localhost refuses the handshake if it is
// forced on.
const useSsl = String(process.env.DB_SSL || '').toLowerCase() === 'true';
const verifySsl = String(process.env.DB_SSL_VERIFY || '').toLowerCase() === 'true';

// The same shape the app used before TLS became optional: a TLSv1.2 object with
// certificate checking off unless DB_SSL_VERIFY=true. Passing `ssl: true` instead
// would make the runtime verify a managed provider's certificate against its own
// trust store, which is a common cause of a failed handshake.
const ssl = useSsl ? { minVersion: 'TLSv1.2', rejectUnauthorized: verifySsl } : undefined;

// What this process is dialling, never including the password. A wrong port is the
// first thing to check when the database times out: TiDB Cloud listens on 4000, a
// normal MySQL on 3306.
console.log(
    `Database target: host=${DB_HOST || '(DB_HOST not set)'} port=${DB_PORT} db=${DB_NAME} ` +
    `tls=${useSsl ? `on (verify=${verifySsl})` : 'off'}`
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
