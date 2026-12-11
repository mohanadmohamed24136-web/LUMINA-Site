require('dotenv').config();
const mysql = require('mysql2/promise');

// TLS is opt-in. A managed MySQL (TiDB, PlanetScale and the like) wants it and
// needs DB_SSL=true; a plain MySQL on localhost refuses the handshake if it is
// forced on. DB_SSL_VERIFY=true additionally checks the server certificate,
// which most managed providers support and a self-signed local server does not.
const useSsl = String(process.env.DB_SSL || '').toLowerCase() === 'true';
const verifySsl = String(process.env.DB_SSL_VERIFY || '').toLowerCase() === 'true';

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'test',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    ...(useSsl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: verifySsl } } : {})
});

module.exports = pool;
