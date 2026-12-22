const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const pool = require('../config/db'); // Import the MySQL connection pool
const dates = require('../lib/date-format');
const testOrders = require('../lib/test-orders');
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('cloudinary').v2;
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const authReturn = require('../../LUMINA/assets/js/auth-return');
const orderPassport = require('./order-passport');
const pricingRoutes = require('./pricing');
// The designer's capacity: how many pieces a studio will make at once, enforced
// where the order is taken.
const designerWorkspace = require('./designer-workspace');
const { pieceName } = require('../lib/piece-name');
const nodemailer = require('nodemailer');
const stripeKey = process.env.STRIPE_SECRET_KEY;
const stripe = (stripeKey && stripeKey.trim() !== '') ? require('stripe')(stripeKey) : null;
const { requireAuth, requireAdmin, requireDesigner, setSessionCookie, clearSessionCookie, isSecretConfigured } = require('../middleware/auth');
const { isTestEmail } = require('../lib/test-accounts');
// Measurement sheets: the schema, the field list and the rule that a
// made-to-measure piece needs a sheet before it can be ordered.
const { ensureSchemaOnce, measurementReady, noteSchemaFailure } = require('./measurements');
const crypto = require('crypto');
const { fail, failUpload } = require('../lib/http-errors');
// Limits that survive a restart, counted in the database. Sign-in and password
// reset are the two doors worth hammering, so they are keyed on the address AND on
// the account the attempt is against: rotating an address does not buy a second
// allowance on the same account.
const rateLimit = require('../lib/rate-limit');
const media = require('../lib/media-cleanup');
const retention = require('../lib/retention');

const ipKey = (req) => 'ip:' + rateLimit.clientIp(req);
const userKey = (req) => (req.user && req.user.id ? 'user:' + req.user.id : 'ip:' + rateLimit.clientIp(req));
const bodyEmail = (field) => (req) => rateLimit.emailKey(req.body && req.body[field]);

// Five sign-ups an hour from one address, three for one email address: a person
// fixing a typo in their email is not locked out, a script making accounts is.
const signupLimit = rateLimit.limiter({
    name: 'signup', limit: 10, windowSeconds: 3600,
    keys: (req) => [ipKey(req)],
    message: 'Too many accounts have been created from this connection. Try again later.'
});
const signupEmailLimit = rateLimit.limiter({
    name: 'signup-email', limit: 3, windowSeconds: 3600,
    keys: bodyEmail('email'),
    message: 'That address has been used for several sign-up attempts. Try again later, or sign in.'
});

// Sign-in: ten tries per account per fifteen minutes, and a wider per-address
// ceiling so a shared connection (a studio, a carrier's network) is not shut out
// by one person's mistakes.
const loginLimit = rateLimit.limiter({
    name: 'login-ip', limit: 30, windowSeconds: 600,
    keys: (req) => [ipKey(req)],
    message: 'Too many sign-in attempts from this connection. Try again in a few minutes.'
});
const loginAccountLimit = rateLimit.limiter({
    name: 'login-account', limit: 10, windowSeconds: 900,
    keys: bodyEmail('email'),
    message: 'Too many sign-in attempts for this account. Try again in a few minutes, or reset the password.'
});

// Password reset: the request that sends a mail, and the token that sets one.
const forgotLimit = rateLimit.limiter({
    name: 'forgot-ip', limit: 10, windowSeconds: 3600,
    keys: (req) => [ipKey(req)],
    message: 'Too many reset requests from this connection. Try again later.'
});
const forgotAccountLimit = rateLimit.limiter({
    name: 'forgot-account', limit: 3, windowSeconds: 3600,
    keys: bodyEmail('email'),
    message: 'A reset link has already been sent for this account. Check the inbox, then try again in an hour.'
});
const resetLimit = rateLimit.limiter({
    name: 'reset-ip', limit: 15, windowSeconds: 3600,
    keys: (req) => [ipKey(req)],
    message: 'Too many password resets from this connection. Try again later.'
});
const resendLimit = rateLimit.limiter({
    name: 'resend-ip', limit: 10, windowSeconds: 3600,
    keys: (req) => [ipKey(req)],
    message: 'Too many verification emails requested from this connection. Try again later.'
});
const resendAccountLimit = rateLimit.limiter({
    name: 'resend-account', limit: 3, windowSeconds: 3600,
    keys: bodyEmail('email'),
    message: 'A verification email has already been sent for this account. Check the inbox, then try again in an hour.'
});

// The owner of a user-scoped path is the session user. An administrator may act
// on another address. The :email in each path is kept only so the existing
// frontend URLs keep working.
function ownerEmail(req) {
    const pathEmail = req.params.email;
    if (req.user && req.user.role === 'admin' && pathEmail) return pathEmail;
    return req.user.email;
}

// An order that fails its own checks is the caller's mistake, not a server fault.
function badRequest(message, code, params) {
    const error = new Error(message);
    error.status = 400;
    // A stable code travels with the sentence. The page owns the wording, so a route
    // never has to know what language the customer is reading in.
    if (code) error.publicCode = code;
    if (params) error.params = params;
    return error;
}

// Columns on products that are never part of a payload that leaves the server:
// the designer's address (pages match on designer_id) and a legacy phone column
// that is always null now but would be published if a row ever had it set.
function stripPrivateProductFields(products) {
    for (const product of products) {
        delete product.designerEmail;
        delete product.phone;
    }
    return products;
}

// A closed account's studio history: the rows go, and their images go with them,
// except any image a published listing still shows. Deleting an image out from
// under a live product would leave a hole on the storefront, so an unreadable
// listing table means nothing is destroyed this time.
async function removeStudioHistory(connection, email) {
    const outcome = { rows: 0, images: 0 };
    if (!email) return outcome;
    try {
        const [generations] = await connection.execute(
            'SELECT image_url FROM ai_generations WHERE user_email = ? LIMIT 500', [email]
        );
        const inUse = new Set();
        try {
            const [listings] = await connection.execute('SELECT img, images FROM products WHERE designerEmail = ?', [email]);
            for (const row of listings) for (const url of media.productImageUrls(row)) inUse.add(url);
        } catch (err) {
            console.error('Studio cleanup could not read the listings, so no image was removed:', err && err.message);
            return outcome;
        }
        const [removed] = await connection.execute('DELETE FROM ai_generations WHERE user_email = ?', [email]);
        outcome.rows = Number(removed.affectedRows) || 0;
        for (const row of generations) {
            if (row.image_url && !inUse.has(row.image_url) && await media.destroyUrl(row.image_url)) {
                outcome.images += 1;
            }
        }
    } catch (err) {
        console.error('Studio cleanup skipped:', err && err.message);
    }
    return outcome;
}

// The order fees live here and nowhere else. processOrder charges from these and
// the cart reads them from /order-config, so the amount on screen and the amount
// charged are the same number by construction.
const SHIPPING_FLAT = 50;
const MTM_DEPOSIT_RATE = 0.5;
// Zero until the business's tax position is settled: the site was charging a 10%
// "tax" that is not Egyptian VAT (14%), so customers were paying an invented charge.
// The field stays, and both the cart and the order read it from here, so setting the
// real rate later is one number.
const TAX_RATE = 0;

// Simulated payment. Off unless the deployment turns it on, so a deployment with
// real Stripe keys behaves exactly as before and this can never become the live
// path by accident. When it is on, checkout runs the normal order pipeline with a
// test payment: the order is stored, stock moves, the receipt and the designer
// alert go out, and no money is taken because no payment provider is called.
const SIMULATED_PAYMENT = /^(1|true|on|yes)$/i.test(String(process.env.SIMULATED_PAYMENT || '').trim());
// What makes an order a test payment. The flag is the record written from now on,
// but orders placed through the simulated checkout before that column existed carry
// only the text marker the old checkout sent ("Direct Protocol (Simulated)"), so the
// text counts too. This is the single definition every admin figure uses; without it
// those older orders read as real money.
const SIMULATED_ORDER_SQL = "(payment_simulated = 1 OR LOWER(COALESCE(payment_method, '')) LIKE '%simulated%')";
const isSimulatedOrder = (order) => Number(order && order.payment_simulated) === 1 || /simulated/i.test(String((order && order.payment_method) || ''));
const SIMULATED_PAYMENT_METHOD = 'Simulated Test Payment';
if (SIMULATED_PAYMENT) {
    console.warn('SIMULATED_PAYMENT is ON: checkout completes orders as test payments. No money is taken and every simulated order is marked as such in the database, the mails and both portals. Turn it off before taking real payments.');
}

if (!stripe) {
    console.warn('STRIPE_SECRET_KEY is missing. Stripe features will be disabled.');
}

// Master Admin Access List
const MASTER_ADMINS = [
    'lumina.future.ai@gmail.com',
    'mohanad.mohamed.24136@gmail.com'
];

// --- AUTO-INITIALIZE TABLES ---
async function initializeDatabase() {
    let connection;
    try {
        connection = await pool.getConnection();
        console.log('--- Initializing Database Tables ---');
        
        const tables = [
            `CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(255) NOT NULL,
                email VARCHAR(255) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                role VARCHAR(50) DEFAULT 'user',
                photo VARCHAR(255),
                bio TEXT,
                subscription_tier VARCHAR(50) DEFAULT 'free',
                productsUploadedToday INT DEFAULT 0,
                lastUploadDate DATETIME DEFAULT CURRENT_TIMESTAMP,
                address TEXT,
                latitude DOUBLE,
                longitude DOUBLE,
                isVerified BOOLEAN DEFAULT FALSE,
                verificationToken VARCHAR(255),
                phone VARCHAR(50),
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS products (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                architect VARCHAR(255) NOT NULL,
                price DECIMAL(10, 2) NOT NULL,
                date VARCHAR(50),
                img VARCHAR(255),
                images JSON,
                isSold BOOLEAN DEFAULT FALSE,
                status VARCHAR(50) DEFAULT 'pending',
                designerEmail VARCHAR(255),
                size_s VARCHAR(255),
                size_m VARCHAR(255),
                size_l VARCHAR(255),
                size_xl VARCHAR(255),
                size_xxl VARCHAR(255),
                quantity INT DEFAULT 1,
                colors TEXT,
                description TEXT,
                isAI BOOLEAN DEFAULT FALSE,
                phone VARCHAR(50),
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS notifications (
                id INT AUTO_INCREMENT PRIMARY KEY, 
                user_email VARCHAR(255), 
                designer_email VARCHAR(255), 
                product_img TEXT, 
                product_name TEXT, 
                message TEXT, 
                status VARCHAR(50) DEFAULT 'unread', 
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS chat_message_alerts (
                id INT AUTO_INCREMENT PRIMARY KEY,
                conversation_id INT,
                message_id INT,
                recipient_email VARCHAR(255),
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                seen_at DATETIME NULL
            )`,
            `CREATE TABLE IF NOT EXISTS orders (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_id VARCHAR(255) UNIQUE,
                user_email VARCHAR(255),
                total_amount DECIMAL(10, 2),
                status VARCHAR(50) DEFAULT 'pending',
                payment_method VARCHAR(50),
                shipping_name VARCHAR(255),
                shipping_phone VARCHAR(50),
                shipping_address TEXT,
                payment_simulated TINYINT(1) DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS order_items (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_id INT,
                product_id INT,
                product_name VARCHAR(255),
                price DECIMAL(10, 2),
                quantity INT,
                architect VARCHAR(255),
                designerEmail VARCHAR(255),
                selected_size VARCHAR(50),
                selected_color VARCHAR(50),
                FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
            )`,
            `CREATE TABLE IF NOT EXISTS cart_items (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_email VARCHAR(255),
                product_id INT,
                name VARCHAR(255),
                price DECIMAL(10, 2),
                img VARCHAR(255),
                architect VARCHAR(255),
                quantity INT DEFAULT 1,
                selected_size VARCHAR(50),
                selected_color VARCHAR(50),
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
            )`,
            `CREATE TABLE IF NOT EXISTS favorites (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_email VARCHAR(255),
                product_id INT,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
            )`,
            `CREATE TABLE IF NOT EXISTS feedbacks (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_email VARCHAR(255),
                user_name VARCHAR(255) DEFAULT 'Anonymous',
                product_id INT,
                rating INT,
                comment TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
            )`,
            `CREATE TABLE IF NOT EXISTS conversations (
                id INT AUTO_INCREMENT PRIMARY KEY,
                kind VARCHAR(32) NOT NULL DEFAULT 'customer_designer',
                customer_email VARCHAR(255) NOT NULL DEFAULT '',
                designer_email VARCHAR(255) NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                last_message_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uniq_conversation (kind, customer_email, designer_email)
            )`,
            `CREATE TABLE IF NOT EXISTS chat_messages (
                id INT AUTO_INCREMENT PRIMARY KEY,
                conversation_id INT NOT NULL,
                sender_email VARCHAR(255) NOT NULL,
                sender_role VARCHAR(32) NOT NULL,
                body TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                read_at DATETIME DEFAULT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            )`,
            `CREATE TABLE IF NOT EXISTS transactions (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_email VARCHAR(255),
                amount DECIMAL(10, 2),
                payment_method VARCHAR(50),
                transaction_type VARCHAR(50),
                payment_simulated TINYINT(1) DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS subscriptions (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT,
                stripe_subscription_id VARCHAR(255),
                stripe_customer_id VARCHAR(255),
                plan_id VARCHAR(255),
                status VARCHAR(50),
                current_period_start DATETIME,
                current_period_end DATETIME,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )`
        ];

        for (const sql of tables) {
            await connection.execute(sql);
        }

        // --- NEW: Schema Migration for Users Table ---
        try {
            console.log('--- Checking for Missing Columns in Users Table ---');
            const [columns] = await connection.execute('SHOW COLUMNS FROM users');
            const columnNames = columns.map(c => c.Field);

            if (!columnNames.includes('weeklyUploadCount')) {
                console.log('Adding weeklyUploadCount column...');
                await connection.execute('ALTER TABLE users ADD COLUMN weeklyUploadCount INT DEFAULT 0');
            }
            if (!columnNames.includes('lastWeeklyReset')) {
                console.log('Adding lastWeeklyReset column...');
                await connection.execute('ALTER TABLE users ADD COLUMN lastWeeklyReset DATETIME DEFAULT CURRENT_TIMESTAMP');
            }
            if (!columnNames.includes('stripe_customer_id')) {
                console.log('Adding stripe_customer_id column...');
                await connection.execute('ALTER TABLE users ADD COLUMN stripe_customer_id VARCHAR(255)');
            }
            if (!columnNames.includes('resetToken')) {
                console.log('Adding resetToken column...');
                await connection.execute('ALTER TABLE users ADD COLUMN resetToken VARCHAR(255)');
            }
            if (!columnNames.includes('resetTokenExpires')) {
                console.log('Adding resetTokenExpires column...');
                await connection.execute('ALTER TABLE users ADD COLUMN resetTokenExpires DATETIME');
            }
            // Set the first time an account dismisses its guide, so the guide is
            // shown once per account and not once per browser.
            if (!columnNames.includes('guide_seen_at')) {
                console.log('Adding guide_seen_at column...');
                await connection.execute('ALTER TABLE users ADD COLUMN guide_seen_at DATETIME DEFAULT NULL');
            }

            // --- Cart Items Migration ---
            console.log('--- Checking for Missing Columns in Cart Items Table ---');
            const [cartColumns] = await connection.execute('SHOW COLUMNS FROM cart_items');
            const cartColumnNames = cartColumns.map(c => c.Field);

            if (!cartColumnNames.includes('name')) {
                console.log('Adding name column to cart_items...');
                await connection.execute('ALTER TABLE cart_items ADD COLUMN name VARCHAR(255)');
            }
            if (!cartColumnNames.includes('price')) {
                console.log('Adding price column to cart_items...');
                await connection.execute('ALTER TABLE cart_items ADD COLUMN price DECIMAL(10, 2)');
            }
            if (!cartColumnNames.includes('img')) {
                console.log('Adding img column to cart_items...');
                await connection.execute('ALTER TABLE cart_items ADD COLUMN img VARCHAR(255)');
            }
            if (!cartColumnNames.includes('architect')) {
                console.log('Adding architect column to cart_items...');
                await connection.execute('ALTER TABLE cart_items ADD COLUMN architect VARCHAR(255)');
            }

            // --- Order Items: production stages ---
            // The designer moves their own pieces through production, and the customer
            // and the admin read the same value. NULL means nobody has picked it up yet.
            console.log('--- Checking for Missing Columns in Order Items Table ---');
            const [itemColumns] = await connection.execute('SHOW COLUMNS FROM order_items');
            const itemColumnNames = itemColumns.map(c => c.Field);

            if (!itemColumnNames.includes('production_stage')) {
                console.log('Adding production_stage column to order_items...');
                await connection.execute('ALTER TABLE order_items ADD COLUMN production_stage VARCHAR(32) DEFAULT NULL');
            }
            if (!itemColumnNames.includes('stage_updated_at')) {
                console.log('Adding stage_updated_at column to order_items...');
                await connection.execute('ALTER TABLE order_items ADD COLUMN stage_updated_at DATETIME DEFAULT NULL');
            }

            // A listing's description in Arabic. The storefront is bilingual and the
            // description is written by a person, so it cannot be translated at run
            // time; the Arabic text sits beside the English one.
            const [productCols] = await connection.execute('SHOW COLUMNS FROM products');
            if (!productCols.map(c => c.Field).includes('description_ar')) {
                console.log('Adding description_ar column to products...');
                await connection.execute('ALTER TABLE products ADD COLUMN description_ar VARCHAR(2000) DEFAULT NULL');
            }

            // The designer's affirmation that the images on a listing are their own
            // work or licensed to them. Stored with the listing, with the time, so
            // LUMINA can show later what was affirmed and when.
            if (!productCols.map(c => c.Field).includes('image_rights_affirmed')) {
                console.log('Adding image_rights_affirmed column to products...');
                await connection.execute('ALTER TABLE products ADD COLUMN image_rights_affirmed TINYINT(1) DEFAULT 0');
            }
            if (!productCols.map(c => c.Field).includes('image_rights_affirmed_at')) {
                console.log('Adding image_rights_affirmed_at column to products...');
                await connection.execute('ALTER TABLE products ADD COLUMN image_rights_affirmed_at DATETIME DEFAULT NULL');
            }

            // An optional note the customer leaves at checkout, shown to the designer
            // who makes the piece and in the admin console.
            const [orderCols] = await connection.execute('SHOW COLUMNS FROM orders');
            if (!orderCols.map(c => c.Field).includes('customer_note')) {
                console.log('Adding customer_note column to orders...');
                await connection.execute('ALTER TABLE orders ADD COLUMN customer_note TEXT');
            }

            // --- Orders Migration ---
            console.log('--- Checking for Missing Columns in Orders Table ---');
            const [orderColumns] = await connection.execute('SHOW COLUMNS FROM orders');
            const orderColumnNames = orderColumns.map(c => c.Field);

            if (!orderColumnNames.includes('stripe_session_id')) {
                console.log('Adding stripe_session_id column to orders...');
                await connection.execute('ALTER TABLE orders ADD COLUMN stripe_session_id VARCHAR(255)');
            }

            // Whether an order was paid with a simulated test payment. Rows that
            // already exist are real or unpaid orders, so the default 0 fits them.
            if (!orderColumnNames.includes('payment_simulated')) {
                console.log('Adding payment_simulated column to orders...');
                await connection.execute('ALTER TABLE orders ADD COLUMN payment_simulated TINYINT(1) DEFAULT 0');
            }

            // Manual payments: money taken outside any gateway (transfer, cash on
            // delivery, other). Recorded by an admin, with who and when, so the
            // revenue figure can include it without pretending a gateway ran.
            const manualCols = [
                ['payment_manual', 'TINYINT(1) DEFAULT 0'],
                ['payment_reference', 'VARCHAR(255)'],
                ['payment_note', 'TEXT'],
                ['payment_recorded_by', 'VARCHAR(255)'],
                ['payment_recorded_at', 'DATETIME'],
                ['workshop_name', 'VARCHAR(255)'],
                ['workshop_note', 'TEXT']
            ];
            for (const [name, type] of manualCols) {
                if (!orderColumnNames.includes(name)) {
                    console.log('Adding ' + name + ' column to orders...');
                    await connection.execute('ALTER TABLE orders ADD COLUMN ' + name + ' ' + type);
                }
            }

            // The production stages moved to the managed-service model. Existing
            // pieces keep working: each old value maps onto the new vocabulary once.
            await connection.execute("UPDATE order_items SET production_stage = 'in_production' WHERE production_stage = 'accepted'");
            await connection.execute("UPDATE order_items SET production_stage = 'quality_check' WHERE production_stage = 'ready'");
            await connection.execute("UPDATE order_items SET production_stage = 'delivery' WHERE production_stage = 'shipped'");

            const [txColumns] = await connection.execute('SHOW COLUMNS FROM transactions');
            if (!txColumns.map(c => c.Field).includes('payment_simulated')) {
                console.log('Adding payment_simulated column to transactions...');
                await connection.execute('ALTER TABLE transactions ADD COLUMN payment_simulated TINYINT(1) DEFAULT 0');
            }
            // A payment row that names its order can be reconciled; one that does not
            // cannot. Additive only: rows written before this column existed stay NULL and
            // are reported as unattributable rather than guessed at.
            if (!txColumns.map(c => c.Field).includes('order_id')) {
                console.log('Adding order_id column to transactions...');
                await connection.execute('ALTER TABLE transactions ADD COLUMN order_id INT DEFAULT NULL');
                try {
                    await connection.execute('ALTER TABLE transactions ADD INDEX idx_order (order_id)');
                } catch (indexErr) {
                    console.error('transactions order_id index: ' + indexErr.message);
                }
            }

            // Measurement sheets. Kicked off here, but not awaited: on a serverless
            // host an instance is frozen as soon as it answers, so a migration that
            // blocks the boot may never finish. The measurement routes await the
            // same memoised run themselves.
            ensureSchemaOnce().catch((err) => noteSchemaFailure(err));

            console.log('--- Schema Migration Completed ---');
        } catch (migrationErr) {
            console.error('Schema Migration Error:', migrationErr);
            // Keep the reason where the health check and the admin route can see
            // it: a serverless host keeps no log to read after the fact.
            noteSchemaFailure(migrationErr);
        }

        console.log('--- Database Tables Initialized Successfully ---');
    } catch (err) {
        console.error('Database Initialization Error:', err);
    } finally {
        if (connection) connection.release();
    }
}

// Run initialization without letting it decide whether the process lives. A slow or
// unreachable database used to reject here and take the whole function down; now it
// is logged and each route answers its own database errors.
initializeDatabase().catch(err => {
    console.error('Database initialization failed; the API will start anyway:', err && err.message);
});

// Setup Nodemailer for Gmail (or any real SMTP)
const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true, // use SSL
    auth: {
        user: process.env.EMAIL_USER,
        pass: (process.env.EMAIL_PASS || '').replace(/\s/g, '') // Remove all spaces from app password
    }
});

// Verify connection configuration
transporter.verify(function (error, success) {
    if (error) {
        console.error('SMTP Verification Error:', error);
    } else {
        console.log('Server is ready to take our messages');
    }
});

// Setup Multer for uploads
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// The local upload directory is created the first time an upload needs it, not at
// boot: a serverless filesystem is read-only apart from /tmp, and a write at module
// load is a boot failure there. If it cannot be created, the failure is logged once
// and the upload itself reports the error.
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
let uploadsDirReady = null;

function ensureUploadsDir() {
    if (uploadsDirReady !== null) return uploadsDirReady;
    try {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        uploadsDirReady = true;
    } catch (dirErr) {
        uploadsDirReady = false;
        console.error('Could not create the uploads directory (uploads will fail):', dirErr.message);
    }
    return uploadsDirReady;
}

let storage;
if (process.env.CLOUDINARY_CLOUD_NAME) {
    storage = new CloudinaryStorage({
        cloudinary: cloudinary,
        params: {
            folder: 'lumina_uploads',
            allowed_formats: ['jpg', 'png', 'jpeg', 'webp', 'gif'],
            transformation: [{ width: 1000, height: 1000, crop: 'limit' }]
        }
    });
    console.log('Using Cloudinary Storage for uploads');
} else {
    storage = multer.diskStorage({
        destination: (req, file, cb) => {
            if (!ensureUploadsDir()) {
                const error = new Error('Uploads are not available on this server.');
                error.status = 500;
                return cb(error);
            }
            cb(null, UPLOADS_DIR);
        },
        filename: (req, file, cb) => {
            const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
            cb(null, uniqueSuffix + path.extname(file.originalname));
        }
    });
    console.log('Using Disk Storage for uploads (Local Development)');
}

// Only images, and only by extension and declared type. Without this, disk
// storage accepts any file and /uploads serves it back from the app's origin.
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit per file
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype) || !ALLOWED_IMAGE_EXT.includes(ext)) {
            const error = new Error('Only JPEG, PNG, WebP or GIF images can be uploaded');
            error.status = 400;
            return cb(error);
        }
        cb(null, true);
    }
});

// Error handling middleware for Multer
const uploadMiddleware = (req, res, next) => {
    // Handling multiple images (max 5)
    upload.array('images', 5)(req, res, function (err) {
        if (err instanceof multer.MulterError) {
            console.error('Multer Error:', err);
            let message = `Upload error: ${err.message}`;
            if (err.code === 'LIMIT_FILE_SIZE') message = 'File too large (Max 10MB)';
            if (err.code === 'LIMIT_FILE_COUNT') message = 'Too many files (Max 5)';
            return res.status(400).json({ error: message });
        } else if (err) {
            console.error('Upload Error:', err);
            return res.status(err.status || 500).json({ error: err.status ? err.message : 'An unknown error occurred during upload.' });
        }
        next();
    });
};

// --- ADMIN PROTOCOL ROUTES ---
// Covers all 14 /admin routes below. requireAdmin reads the role from the
// database row for the session user, so a forged or edited client cannot pass.
router.use('/admin', requireAdmin);

router.get('/admin/stats', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        // Revenue is money taken. A pending order has been charged nothing, so it
        // is not revenue; only the statuses a verified payment produces count. A
        // simulated test payment is confirmed like a real one, so it is excluded by
        // the marker and reported on its own instead of inflating the total.
        const PAID_ORDER_SQL = "status IN ('confirmed', 'shipped', 'delivered')";
        const REAL_PAID_SQL = `${PAID_ORDER_SQL} AND NOT ${SIMULATED_ORDER_SQL}`;
        const [[{ revenue }]] = await connection.execute(`SELECT IFNULL(SUM(total_amount), 0) as revenue FROM orders WHERE ${REAL_PAID_SQL}`);
        const [[{ simulatedRevenue }]] = await connection.execute(`SELECT IFNULL(SUM(total_amount), 0) as simulatedRevenue FROM orders WHERE ${PAID_ORDER_SQL} AND ${SIMULATED_ORDER_SQL}`);
        // Manual payments are real money, so they are inside revenue; they are also
        // reported on their own so the figure can be read without the gateway ones.
        const [[{ manualRevenue }]] = await connection.execute(`SELECT IFNULL(SUM(total_amount), 0) as manualRevenue FROM orders WHERE ${REAL_PAID_SQL} AND payment_manual = 1`);
        const [[{ manualOrders }]] = await connection.execute('SELECT COUNT(*) as manualOrders FROM orders WHERE payment_manual = 1');
        const [[{ orders }]] = await connection.execute('SELECT COUNT(*) as orders FROM orders');
        const [[{ simulatedOrders }]] = await connection.execute(`SELECT COUNT(*) as simulatedOrders FROM orders WHERE ${SIMULATED_ORDER_SQL}`);
        const [[{ designers }]] = await connection.execute('SELECT COUNT(*) as designers FROM users WHERE role = "designer"');
        const [[{ pending }]] = await connection.execute('SELECT COUNT(*) as pending FROM products WHERE status = "pending"');
        const [monthlyRev] = await connection.execute(`SELECT DATE_FORMAT(created_at, '%b') as month, SUM(total_amount) as total FROM orders WHERE ${REAL_PAID_SQL} AND created_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH) GROUP BY month ORDER BY MIN(created_at)`);
        const [userDist] = await connection.execute(`SELECT role, COUNT(*) as count FROM users GROUP BY role`);
        const [orderDist] = await connection.execute(`SELECT status, COUNT(*) as count FROM orders GROUP BY status`);
        res.json({ revenue, simulatedRevenue, manualRevenue, manualOrders, orders, simulatedOrders, designers, pending, charts: { monthlyRevenue: monthlyRev, userDistribution: userDist, orderDistribution: orderDist } });
    } catch (err) {
        console.error('Admin Stats Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/notifications', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        try { await connection.execute('ALTER TABLE users ADD COLUMN last_active_at DATETIME NULL'); } catch (e) {}
        await connection.execute(`CREATE TABLE IF NOT EXISTS notifications (id INT AUTO_INCREMENT PRIMARY KEY, user_email VARCHAR(255), designer_email VARCHAR(255), product_img TEXT, product_name TEXT, message TEXT, status VARCHAR(50) DEFAULT 'unread', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        
        // Ensure columns are updated for existing tables
        try {
            await connection.execute('ALTER TABLE notifications MODIFY COLUMN product_img TEXT');
            await connection.execute('ALTER TABLE notifications MODIFY COLUMN product_name TEXT');
        } catch (e) {}
        const [notifications] = await connection.execute('SELECT * FROM notifications ORDER BY id DESC LIMIT 50');
        res.json(notifications);
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/logs', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [logs] = await connection.execute('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100');
        res.json(logs);
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.post('/admin/notifications/read', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.execute("UPDATE notifications SET status = 'read' WHERE status = 'unread'");
        res.json({ success: true });
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/products', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [products] = await connection.execute('SELECT * FROM products ORDER BY id DESC');
        res.json(products);
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.put('/admin/products/:id/status', async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        const { status } = req.body;
        connection = await pool.getConnection();
        await connection.execute('UPDATE products SET status = ? WHERE id = ?', [status, id]);
        res.json({ success: true });
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/orders', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [orders] = await connection.execute('SELECT * FROM orders ORDER BY id DESC');
        // One answer for the console: an order from the simulated checkout is a test
        // payment whether it carries the flag or only the older text marker.
        for (let order of orders) {
            order.payment_simulated = isSimulatedOrder(order) ? 1 : 0;
        }
        for (let order of orders) {
            const [items] = await connection.execute('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
            order.items = items;
        }
        res.json(orders);
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

const ORDER_STATUSES = ['pending', 'processing', 'confirmed', 'shipped', 'delivered', 'cancelled'];

router.put('/admin/orders/:id/status', async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (!ORDER_STATUSES.includes(status)) {
            return res.status(400).json({ error: 'Unknown order status' });
        }
        const cancelReason = String((req.body && req.body.reason) || '').trim();
        const orderIdNumber = parseInt(id, 10);
        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [orders] = await connection.execute('SELECT id, status FROM orders WHERE id = ? FOR UPDATE', [id]);
        if (orders.length === 0) {
            await connection.rollback();
            return res.status(404).json({ error: 'Order not found' });
        }
        const previousStatus = orders[0].status;

        // A cancellation keeps the party, the reason and the stage it happened at,
        // so a cancellation without a reason is refused rather than recorded empty.
        if (status === 'cancelled' && previousStatus !== 'cancelled') {
            const checked = require('../lib/order-passport').validateCancellation({
                reason: cancelReason,
                requestedBy: req.user ? req.user.email : '',
                stage: previousStatus
            });
            if (!checked.ok) {
                await connection.rollback();
                return res.status(400).json({ error: checked.errors[0], errors: checked.errors });
            }
        }

        await connection.execute('UPDATE orders SET status = ? WHERE id = ?', [status, id]);

        // An order's stage and a piece's own production stage are two different fields,
        // and this dialog used to write only the first: an operator could mark an order
        // delivered while the piece underneath still read "not started", which makes a
        // delivery record say two things at once. Advancing an order now carries its
        // pieces to the stage that matches, and never walks one backwards.
        const PIECE_CARRY = { confirmed: 'in_production', shipped: 'delivery', delivered: 'delivery' };
        const PIECE_ORDER = ['', 'in_production', 'quality_check', 'delivery'];
        const carryTo = PIECE_CARRY[status];
        if (carryTo) {
            const [pieces] = await connection.execute('SELECT id, production_stage FROM order_items WHERE order_id = ?', [id]);
            for (const piece of pieces) {
                const current = String(piece.production_stage || '');
                if (PIECE_ORDER.indexOf(current) < PIECE_ORDER.indexOf(carryTo)) {
                    await connection.execute(
                        'UPDATE order_items SET production_stage = ?, stage_updated_at = NOW() WHERE id = ?',
                        [carryTo, piece.id]
                    );
                }
            }
        }

        // Cancelling an order puts its pieces back on sale. The order took them out
        // of the listing when it was placed, and nothing put them back, so a
        // cancelled order used to leave the piece marked sold for good. Guarded on
        // the previous status so a second cancel of the same order adds nothing.
        if (status === 'cancelled' && previousStatus !== 'cancelled') {
            const [items] = await connection.execute('SELECT product_id, quantity FROM order_items WHERE order_id = ?', [id]);
            for (const item of items) {
                if (!item.product_id) continue;
                await connection.execute(
                    'UPDATE products SET quantity = quantity + ?, isSold = 0 WHERE id = ?',
                    [item.quantity || 1, item.product_id]
                );
            }
        }

        // The detail underneath the five customer-visible stages: who moved the order,
        // when, and, when it was cancelled, who asked and why.
        try {
            await orderPassport.recordStageEvent(connection, {
                orderId: orderIdNumber,
                from: previousStatus,
                to: status,
                actorEmail: req.user ? req.user.email : null,
                actorRole: req.user ? req.user.role : null,
                note: cancelReason || null
            });
            if (status === 'cancelled' && previousStatus !== 'cancelled') {
                const stage = await orderPassport.stageAtCancel(connection, orderIdNumber, previousStatus);
                // The party who asked: the customer's own account when the request came
                // from them, otherwise the admin recording it.
                const askedBy = String((req.body && req.body.requested_by) || '').trim();
                const actor = req.user ? req.user.email : 'unknown';
                await orderPassport.recordCancellation(connection, {
                    orderId: orderIdNumber,
                    requestedBy: askedBy || actor,
                    requestedByRole: askedBy && askedBy.toLowerCase() !== String(actor).toLowerCase() ? 'customer' : 'admin',
                    reason: cancelReason,
                    stage: stage
                });
            }
        } catch (passportErr) {
            console.error('Could not record the passport entry for order ' + id + ':', passportErr.message);
        }

        await connection.commit();
        res.json({ success: true });
    } catch (err) {
        if (connection) await connection.rollback();
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// A made-to-measure piece does not reach the cutting table until its sheet is
// cleared and the deposit is paid. Both stage routes ask this before they move a
// piece into production; a stock piece has nothing to gate.
async function cutBlockedReason(connection, itemId) {
    let rows;
    try {
        [rows] = await connection.execute(
            `SELECT i.measurement_profile_id, i.sheet_status, i.design_spec_id, i.design_spec_version, o.deposit_paid, o.user_email
             FROM order_items i JOIN orders o ON o.id = i.order_id
             WHERE i.id = ?`,
            [itemId]
        );
    } catch (err) {
        // The specification columns arrive with the design-specs schema guard. Until
        // it has run, the older query is the whole check rather than a failed one.
        [rows] = await connection.execute(
            `SELECT i.measurement_profile_id, i.sheet_status, o.deposit_paid, o.user_email
             FROM order_items i JOIN orders o ON o.id = i.order_id
             WHERE i.id = ?`,
            [itemId]
        );
    }
    if (rows.length === 0) return null;
    const row = rows[0];
    if (row.measurement_profile_id === null || row.measurement_profile_id === undefined) return null;
    if (row.sheet_status !== 'cleared') {
        return 'This piece cannot go into production until its measurement sheet is cleared.';
    }
    if (!Number(row.deposit_paid)) {
        return 'This piece cannot go into production until the deposit is paid.';
    }
    if (row.design_spec_id) {
        const approved = await specApproved(connection, row.design_spec_id, row.design_spec_version, row.user_email);
        if (!approved) {
            return 'This piece cannot go into production until the customer approves the production specification it was ordered against.';
        }
    }
    return null;
}

// Whether this customer approved this exact specification version.
async function specApproved(connection, specId, specVersion, userEmail) {
    try {
        const [rows] = await connection.execute(
            'SELECT id FROM design_spec_approvals WHERE spec_id = ? AND spec_version = ? AND user_email = ? LIMIT 1',
            [specId, specVersion, userEmail]
        );
        return rows.length > 0;
    } catch (err) {
        console.error('Specification approval check failed:', err.message);
        return false;
    }
}

// The published specification a customer must have approved before ordering. No
// published specification means the listing behaves as it always has.
async function approvedSpecFor(connection, productId, userEmail) {
    try {
        const [specs] = await connection.execute(
            'SELECT id, current_version, status FROM design_specs WHERE product_id = ? LIMIT 1',
            [productId]
        );
        if (specs.length === 0 || specs[0].status !== 'published') return {};
        const spec = specs[0];
        const approved = await specApproved(connection, spec.id, spec.current_version, userEmail);
        if (!approved) {
            return { error: 'Review and approve the production specification for this piece before ordering it.' };
        }
        // The material the customer approved, so the order can record which fabric it
        // was agreed on rather than only that a specification existed.
        let materialId = null;
        let specFields = {};
        try {
            const [versions] = await connection.execute(
                'SELECT fields_json FROM design_spec_versions WHERE spec_id = ? AND version = ? LIMIT 1',
                [spec.id, spec.current_version]
            );
            if (versions.length > 0) {
                const raw = versions[0].fields_json;
                specFields = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
                if (specFields && specFields.material_id) materialId = Number(specFields.material_id) || null;
            }
        } catch (materialErr) {
            // A specification that cannot be read is still an approved specification:
            // the order goes through, and the estimate says what is missing.
            console.error('Could not read the fields on the specification:', materialErr.message);
        }
        return { spec_id: spec.id, version: spec.current_version, material_id: materialId, fields: specFields };
    } catch (err) {
        // Before the design-specs schema exists there is nothing to approve.
        console.error('Could not read the production specification, continuing without it:', err.message);
        return {};
    }
}

// The admin keeps oversight of the production stages and can set any of them,
// forwards or back, or clear one. The designer's own route stays forward-only.
router.put('/admin/order-items/:id/stage', async (req, res) => {
    let connection;
    try {
        const itemId = parseInt(req.params.id, 10);
        const stage = req.body.stage === null || req.body.stage === '' ? null : String(req.body.stage || '');
        if (!Number.isInteger(itemId)) {
            return res.status(400).json({ error: 'An order item id is required' });
        }
        if (stage !== null && !PRODUCTION_STAGES.includes(stage)) {
            return res.status(400).json({ error: 'Unknown production stage' });
        }
        connection = await pool.getConnection();
        if (stage === 'in_production') {
            const blocked = await cutBlockedReason(connection, itemId);
            if (blocked) return res.status(409).json({ error: blocked });
        }
        const [before] = await connection.execute(
            'SELECT order_id, production_stage FROM order_items WHERE id = ?',
            [itemId]
        );
        if (before.length === 0) return res.status(404).json({ error: 'Order item not found' });
        const [result] = await connection.execute(
            'UPDATE order_items SET production_stage = ?, stage_updated_at = NOW() WHERE id = ?',
            [stage, itemId]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Order item not found' });
        }
        // Who moved this piece, and from where to where. The stage itself stays the
        // five the customer already sees; this is the detail underneath.
        try {
            await orderPassport.recordStageEvent(connection, {
                orderId: before[0].order_id,
                orderItemId: itemId,
                from: before[0].production_stage || null,
                to: stage,
                actorEmail: req.user ? req.user.email : null,
                actorRole: req.user ? req.user.role : null,
                note: req.body && req.body.note ? req.body.note : null
            });
        } catch (eventErr) {
            console.error('Could not record the stage change on item ' + itemId + ':', eventErr.message);
        }
        res.json({ success: true, stage: stage });
    } catch (err) {
        console.error('Admin stage override error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Money taken outside a gateway: a bank transfer, cash on delivery, or another
// arrangement. The admin records the method, a reference and a note; the order keeps
// who recorded it and when. A pending order becomes confirmed, because it is paid.
const MANUAL_PAYMENT_METHODS = ['transfer', 'cash_on_delivery', 'other'];

router.put('/admin/orders/:id/manual-payment', async (req, res) => {
    let connection;
    try {
        const orderId = parseInt(req.params.id, 10);
        const method = String(req.body.method || '').trim();
        const reference = String(req.body.reference || '').trim().slice(0, 255);
        const note = String(req.body.note || '').trim().slice(0, 1000);
        if (!Number.isInteger(orderId)) {
            return res.status(400).json({ error: 'An order id is required' });
        }
        if (!MANUAL_PAYMENT_METHODS.includes(method)) {
            return res.status(400).json({ error: 'Choose a payment method: transfer, cash on delivery or other' });
        }
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT id, status FROM orders WHERE id = ?', [orderId]);
        if (rows.length === 0) return res.status(404).json({ error: 'Order not found' });
        if (rows[0].status === 'cancelled') {
            return res.status(409).json({ error: 'This order was cancelled' });
        }
        const nextStatus = rows[0].status === 'pending' ? 'confirmed' : rows[0].status;
        await connection.execute(
            // Clearing the test-payment marker is the point: money taken by transfer is
            // real money, and the revenue query excludes anything still marked as a
            // simulated payment. Without this a manually paid order stayed at zero.
            `UPDATE orders SET payment_manual = 1, payment_simulated = 0, payment_method = ?, payment_reference = ?,
             payment_note = ?, payment_recorded_by = ?, payment_recorded_at = NOW(), status = ?
             WHERE id = ?`,
            [method, reference || null, note || null, req.user.email, nextStatus, orderId]
        );
        // On a made-to-measure order the money collected at this point is the
        // deposit, and the cutting table reads that flag. Recorded here so the two
        // cannot disagree.
        const [[orderRow]] = await connection.execute('SELECT deposit_amount, deposit_paid FROM orders WHERE id = ?', [orderId]);
        if (orderRow && Number(orderRow.deposit_amount) > 0 && !Number(orderRow.deposit_paid)) {
            await connection.execute("UPDATE orders SET deposit_paid = 1, deposit_paid_at = NOW(), deposit_method = 'manual' WHERE id = ?", [orderId]);
            await connection.execute('UPDATE order_items SET deposit_paid = 1 WHERE order_id = ?', [orderId]);
        }
        res.json({ success: true, method: method, status: nextStatus });
    } catch (err) {
        console.error('Manual payment error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Whether a listing is a stock piece or cut to measure, and its lead time. The
// designer sets it when uploading; this is how a piece already on the site is
// switched without SQL, and how a test listing is made and removed.
router.put('/admin/products/:id/type', async (req, res) => {
    let connection;
    try {
        const productId = parseInt(req.params.id, 10);
        if (!Number.isInteger(productId)) return res.status(400).json({ error: 'A product id is required' });
        const productType = String(req.body.product_type || '') === 'made_to_measure' ? 'made_to_measure' : 'stock';
        let leadTimeDays = null;
        if (productType === 'made_to_measure') {
            leadTimeDays = parseInt(req.body.lead_time_days, 10);
            if (!Number.isInteger(leadTimeDays) || leadTimeDays < 1 || leadTimeDays > 120) {
                return res.status(400).json({ error: 'A made-to-measure piece needs a lead time between 1 and 120 days' });
            }
        }
        const fitOptions = String(req.body.fit_options || '').trim().slice(0, 120) || 'slim,regular,relaxed';
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'UPDATE products SET product_type = ?, lead_time_days = ?, fit_options = ? WHERE id = ?',
            [productType, leadTimeDays, fitOptions, productId]
        );
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Product not found' });
        res.json({ success: true, product_type: productType, lead_time_days: leadTimeDays, fit_options: fitOptions });
    } catch (err) {
        console.error('Admin product type error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// The workshop that makes the piece, and any note about it.
router.put('/admin/orders/:id/workshop', async (req, res) => {
    let connection;
    try {
        const orderId = parseInt(req.params.id, 10);
        if (!Number.isInteger(orderId)) {
            return res.status(400).json({ error: 'An order id is required' });
        }
        const name = String(req.body.name || '').trim().slice(0, 255);
        const note = String(req.body.note || '').trim().slice(0, 1000);
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'UPDATE orders SET workshop_name = ?, workshop_note = ? WHERE id = ?',
            [name || null, note || null, orderId]
        );
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Order not found' });
        res.json({ success: true, name: name || null, note: note || null });
    } catch (err) {
        console.error('Workshop error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/designers', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [designers] = await connection.execute('SELECT id, username, email, phone, bio, photo, address, productsUploadedToday, subscription_tier FROM users WHERE role = "designer" ORDER BY id DESC');
        res.json(designers);
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/users', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT id, username, email, role, subscription_tier, isVerified FROM users WHERE role != "admin" ORDER BY id DESC');
        res.json(users);
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// A designer's public bio, written by an administrator. The designer page prints it as
// it is, so it is the one sentence a visitor reads about the person behind a piece. There
// is no admin route for it before this one, and a bio cannot be invented from their work
// by the page itself, so the sentence has to be stored.
router.put('/admin/designers/:id/bio', async (req, res) => {
    let connection;
    try {
        const raw = typeof req.body.bio === 'string' ? req.body.bio : '';
        // Folded, not rejected: a pasted sentence with a newline still saves.
        const bio = raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!bio) return res.status(400).json({ error: 'A bio is required', code: 'bio_required' });
        if (bio.length > 300) return res.status(400).json({ error: 'A bio cannot be longer than 300 characters', code: 'bio_too_long' });

        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT id, role, username FROM users WHERE id = ?', [req.params.id]);
        if (users.length === 0) return res.status(404).json({ error: 'Designer not found' });
        if (users[0].role !== 'designer') {
            return res.status(400).json({ error: 'Only a designer account has a public bio' });
        }
        await connection.execute('UPDATE users SET bio = ? WHERE id = ?', [bio, users[0].id]);
        res.json({ success: true, id: users[0].id, username: users[0].username, bio: bio });
    } catch (err) {
        console.error('Designer bio error:', err.message);
        res.status(500).json({ error: 'Could not save the bio' });
    } finally {
        if (connection) connection.release();
    }
});

// Mark an account verified. This is the support action for a signup whose
// verification mail never arrived: it flips isVerified and clears the unused
// token, and nothing else. No password reset, no session, no impersonation, and
// the account still signs in with its own password.
router.put('/admin/users/:id/verify', async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT id, username, email, role, isVerified FROM users WHERE id = ?', [id]);
        if (users.length === 0) return res.status(404).json({ error: 'User not found' });

        const user = users[0];
        if (user.role === 'admin') {
            return res.status(400).json({ error: 'Admin accounts are verified by their own sign-in; this action is for customer and designer accounts.' });
        }
        if (user.isVerified) {
            return res.json({ success: true, id: user.id, email: user.email, isVerified: true, alreadyVerified: true });
        }

        // The unused token goes with it, so an old verification link stops working
        // once an admin has done this by hand.
        await connection.execute('UPDATE users SET isVerified = 1, verificationToken = NULL WHERE id = ?', [id]);

        // Audit trail. The notifications table is what the admin log view reads, so
        // the record says who did it, to whom, and when.
        await connection.execute(
            'INSERT INTO notifications (user_email, designer_email, product_img, product_name, message, status) VALUES (?, ?, ?, ?, ?, ?)',
            [user.email, req.user.email, null, 'Account verification',
             `Admin ${req.user.email} marked ${user.email} (${user.username}) verified at ${dates.dateTime(new Date())}`,
             'unread']
        );

        console.log(`Admin ${req.user.email} marked ${user.email} verified`);
        res.json({ success: true, id: user.id, email: user.email, isVerified: true });
    } catch (err) {
        console.error('Verify User Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.delete('/admin/users/:id', async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        connection = await pool.getConnection();
        if (id == 1) return res.status(403).json({ error: 'Root administrator cannot be deleted' });
        const [targets] = await connection.execute('SELECT role, email, photo FROM users WHERE id = ?', [id]);
        if (targets.length === 0) return res.status(404).json({ error: 'User not found' });
        if (targets[0].role === 'admin') return res.status(403).json({ error: 'Administrator accounts cannot be deleted here' });
        await connection.execute('DELETE FROM users WHERE id = ?', [id]);

        // The files the account pointed at go with it. The row is already gone, so a
        // storage failure can never put the account back or keep it half deleted.
        const target = targets[0];
        const filesRemoved = await media.destroyAll(target.photo ? [target.photo] : []);
        const studio = await removeStudioHistory(connection, target.email);
        res.json({
            success: true,
            files_removed: filesRemoved,
            studio_generations_removed: studio.rows,
            studio_images_removed: studio.images,
            measurement_sheets: 'deleted within ' + retention.RULES.orphanMeasurementDays + ' days by the retention run'
        });
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/feedbacks', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [feedbacks] = await connection.execute(`SELECT f.*, u.username as user_name, p.name as product_name FROM feedbacks f LEFT JOIN users u ON f.user_email = u.email LEFT JOIN products p ON f.product_id = p.id ORDER BY f.id DESC`);
        res.json(feedbacks);
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.delete('/admin/feedbacks/:id', async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        connection = await pool.getConnection();
        await connection.execute('DELETE FROM feedbacks WHERE id = ?', [id]);
        res.json({ success: true });
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admin/finance', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [transactions] = await connection.execute('SELECT * FROM transactions ORDER BY id DESC LIMIT 100');
        // A simulated test payment is stored so the flow can be walked, but it is
        // not money: the totals count only real transactions, and the simulated
        // amount is reported on its own so it is visible without being revenue.
        const [[stats]] = await connection.execute(`SELECT
            IFNULL(SUM(CASE WHEN ${SIMULATED_ORDER_SQL} THEN 0 ELSE amount END), 0) as total_revenue,
            IFNULL(SUM(CASE WHEN ${SIMULATED_ORDER_SQL} THEN 0 ELSE 1 END), 0) as total_transactions,
            IFNULL(SUM(CASE WHEN ${SIMULATED_ORDER_SQL} THEN amount ELSE 0 END), 0) as simulated_total,
            IFNULL(SUM(CASE WHEN ${SIMULATED_ORDER_SQL} THEN 1 ELSE 0 END), 0) as simulated_transactions
            FROM transactions`);
        res.json({ transactions, stats });
    } catch (err) {
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// A signed-in user's own transactions. The designer portal's Finance tab used
// the admin route for this and would break once /admin is closed.
router.get('/finance/me', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [transactions] = await connection.execute(
            'SELECT * FROM transactions WHERE user_email = ? ORDER BY id DESC LIMIT 100',
            [req.user.email]
        );
        const [[stats]] = await connection.execute(
            'SELECT IFNULL(SUM(amount), 0) as total_revenue, COUNT(*) as total_transactions FROM transactions WHERE user_email = ?',
            [req.user.email]
        );
        res.json({ transactions, stats });
    } catch (err) {
        console.error('Personal Finance Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});


// The language a message is written in, carried with the request that caused it.
// The page keeps the choice in the same `lang` cookie the site already uses, so the
// server does not need a second store of it: a customer reading Arabic gets Arabic
// mail, and a request without the cookie keeps the English it has always had.
function requestLanguage(req) {
    const raw = (req && req.headers && req.headers.cookie) || '';
    const match = /(?:^|;\s*)lang=(ar|en)(?:;|$)/.exec(raw);
    return match && match[1] === 'ar' ? 'ar' : 'en';
}

// --- AUTH ROUTES ---
// One verification email, used by signup and by the resend route, so the two
// cannot drift apart.
function verificationReturn(value) {
    const path = authReturn.target(value);
    return path ? '&return=' + encodeURIComponent(path) : '';
}

function verificationMail(username, email, verificationLink, lang) {
    // The customer chooses the language on the site and is then sent mail, so the
    // choice has to travel with the message. Arabic is written here as Arabic, not
    // as an English template with the words swapped: the subject, the sentence and
    // the button all read the way the site reads in Arabic.
    if (lang === 'ar') {
        return {
            from: `"LUMINA" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: 'فعّل حسابك في LUMINA',
            text: `أهلاً ${username}. فعّل حسابك في LUMINA من هذا الرابط: ${verificationLink}`,
            html: `
                <div dir="rtl" style="font-family: 'Segoe UI', Tahoma, Arial, sans-serif; padding: 40px; background-color: #050505; color: #ffffff; border-radius: 30px; max-width: 600px; margin: auto; border: 1px solid #1a1a1a; text-align: right;">
                    <div style="text-align: center; margin-bottom: 30px;">
                        <h1 style="color: #00F0FF; letter-spacing: 5px; margin: 0; font-size: 32px;">LUMINA</h1>
                    </div>
                    <div style="background: rgba(255,255,255,0.03); padding: 30px; border-radius: 20px; border: 1px solid rgba(0,240,255,0.1);">
                        <p style="font-size: 18px; line-height: 1.9; margin: 0 0 18px;">أهلاً <span style="color: #00F0FF; font-weight: bold;">${username}</span>.</p>
                        <p style="font-size: 15px; color: #ccc; line-height: 1.9; margin: 0 0 28px;">حسابك في LUMINA جاهز، وباقي خطوة واحدة: اضغط الزر تحت لتأكيد بريدك وتفعيل الحساب.</p>
                        <div style="text-align: center;">
                            <a href="${verificationLink}" style="display: inline-block; padding: 16px 38px; background-color: #00F0FF; color: #000000; text-decoration: none; font-weight: 900; border-radius: 15px; font-size: 15px;">فعّل الحساب</a>
                        </div>
                    </div>
                    <div style="margin-top: 36px; text-align: center; border-top: 1px solid #1a1a1a;">
                        <p style="color: #666; font-size: 12px; line-height: 1.9; margin-top: 18px;">
                            هذه رسالة تلقائية من LUMINA.<br>
                            إن لم تكن أنت من أنشأ هذا الحساب، تجاهل هذه الرسالة ولن يحدث شيء.
                        </p>
                    </div>
                </div>
            `
        };
    }
    // The English branch reads like the Arabic one: one sender name, one plain
    // request to confirm an address. Nothing here should look like a different
    // company or like an attempt to get a password.
    return {
            from: `"LUMINA" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: 'Verify your LUMINA account',
            text: `Hello ${username}. Confirm your email address to finish setting up your LUMINA account: ${verificationLink}`,
            html: `
                <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; background-color: #050505; color: #ffffff; border-radius: 30px; max-width: 600px; margin: auto; border: 1px solid #1a1a1a;">
                    <div style="text-align: center; margin-bottom: 30px;">
                        <h1 style="color: #00F0FF; letter-spacing: 5px; margin: 0; font-size: 32px;">LUMINA</h1>
                    </div>
                    <div style="background: rgba(255,255,255,0.03); padding: 30px; border-radius: 20px; border: 1px solid rgba(0,240,255,0.1);">
                        <p style="font-size: 18px; line-height: 1.6; margin: 0 0 18px;">Hello <span style="color: #00F0FF; font-weight: bold;">${username}</span>.</p>
                        <p style="font-size: 15px; color: #ccc; line-height: 1.7; margin: 0 0 28px;">Your LUMINA account is ready. One step left: confirm your email address to finish setting it up.</p>
                        <div style="text-align: center;">
                            <a href="${verificationLink}" style="display: inline-block; padding: 16px 38px; background-color: #00F0FF; color: #000000; text-decoration: none; font-weight: 900; border-radius: 15px; font-size: 15px;">Confirm my email</a>
                        </div>
                    </div>
                    <div style="margin-top: 36px; text-align: center; border-top: 1px solid #1a1a1a;">
                        <p style="color: #666; font-size: 12px; line-height: 1.9; margin-top: 18px;">
                            This message was sent by LUMINA because this address was used to create an account.<br>
                            If that was not you, ignore this email and nothing will happen.
                        </p>
                    </div>
                </div>
            `,
            headers: {
                'List-Unsubscribe': `<mailto:${process.env.EMAIL_USER}?subject=unsubscribe>`,
                'X-Entity-Ref-ID': uuidv4()
            }
        };
}

router.post('/auth/signup', signupLimit, signupEmailLimit, async (req, res) => {
    console.log('--- Signup Attempt ---');
    let connection;
    try {
        const { username, email, password, role, address, latitude, longitude } = req.body;
        console.log(`User: ${username}, Email: ${email}, Role: ${role}`);
        
        connection = await pool.getConnection();
        
        // Check if email already exists
        const [existingUsers] = await connection.execute('SELECT id FROM users WHERE email = ?', [email]);
        if (existingUsers.length > 0) {
            console.log('Error: Email already exists');
            return res.status(400).json({ error: 'Email already exists', code: 'auth_email_taken' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);
        const verificationToken = uuidv4();

        // Enforce Admin Role only for Master Admins
        // The form creates a customer; the API used to create a "user", so the same
        // signup produced two different roles depending on where it came from.
        let finalRole = role === 'designer' ? 'designer' : 'customer';
        if (MASTER_ADMINS.includes(email.toLowerCase())) {
            finalRole = 'admin';
        } else if (role === 'admin') {
            finalRole = 'customer'; // Demote any attempt to signup as admin if not in list
        }

        const newUser = {
            username,
            email,
            password: hashedPassword,
            role: finalRole,
            photo: null,
            productsUploadedToday: 0,
            lastUploadDate: new Date().toISOString().slice(0, 19).replace('T', ' '),
            address: address || '',
            latitude: latitude || null,
            longitude: longitude || null,
            isVerified: 0,
            verificationToken: verificationToken
        };

        const [result] = await connection.execute(
            'INSERT INTO users (username, email, password, role, photo, productsUploadedToday, lastUploadDate, address, latitude, longitude, isVerified, verificationToken) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [newUser.username, newUser.email, newUser.password, newUser.role, newUser.photo, newUser.productsUploadedToday, newUser.lastUploadDate, newUser.address, newUser.latitude, newUser.longitude, newUser.isVerified, newUser.verificationToken]
        );

        console.log('Signup Successful! Verification email sent.');
        
        const protocol = req.protocol;
        const host = req.get('host');
        const verificationLink = `${protocol}://${host}/api/auth/verify?token=${verificationToken}${verificationReturn(req.body.returnTo)}`;
        
        const mailOptions = verificationMail(username, email, verificationLink, requestLanguage(req));

        let mailFailed = false;
        try {
            console.log(`Attempting to send email to ${email} using ${process.env.EMAIL_USER}...`);
            await transporter.sendMail(mailOptions);
            console.log('Email sent successfully to:', email);
        } catch (mailErr) {
            // The account row is already committed and valid. Throwing here answered
            // 500 after the account existed, so the client retried into "email already
            // exists" with no way to verify. The signup succeeds and the login page
            // can send the link again.
            mailFailed = true;
            console.error(`Verification mail to ${email} failed:`, mailErr.message);
        }

        console.log(`\n\n=================================================`);
        console.log(`🚀 [DEVELOPMENT] VERIFICATION LINK FOR: ${email}`);
        console.log(`👉 ${verificationLink}`);
        console.log(`=================================================\n\n`);

        res.status(201).json({ 
            message: mailFailed
                ? 'Account created, but the verification email could not be sent. Use "Send the verification email again" on the login page.'
                : 'Signup successful. Please check your email to verify your account.',
            code: mailFailed ? 'signup_created_no_mail' : 'signup_created',
            // Echoed back outside production only, so a public deployment cannot
            // be verified without reading the mailbox.
            devLink: process.env.NODE_ENV === 'production' ? undefined : verificationLink
        });
    } catch (err) {
        console.error('Signup Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- PASSWORD RESET ---
// Two steps: ask for a link, then set a new password with the token in it. The
// request step answers the same way whether or not the address has an account,
// so it cannot be used to find out who is registered.
const RESET_TTL_MINUTES = 60;

function resetMail(username, resetLink) {
    return {
        from: `"LUMINA" <${process.env.EMAIL_USER}>`,
        to: undefined,
        subject: 'Reset your LUMINA password',
        text: `Set a new LUMINA password using this link, valid for ${RESET_TTL_MINUTES} minutes: ${resetLink}`,
        html: `
            <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; background-color: #050505; color: #ffffff; border-radius: 30px; max-width: 600px; margin: auto; border: 1px solid #1a1a1a;">
                <div style="text-align: center; margin-bottom: 30px;">
                    <h1 style="color: #00F0FF; text-transform: uppercase; letter-spacing: 5px; margin: 0; font-size: 32px;">LUMINA</h1>
                    <p style="color: #666; font-size: 10px; text-transform: uppercase; letter-spacing: 2px;">Password Reset</p>
                </div>
                <div style="background: rgba(255,255,255,0.03); padding: 30px; border-radius: 20px; border: 1px solid rgba(0,240,255,0.1);">
                    <p style="font-size: 16px; line-height: 1.6; margin-bottom: 20px;">Hello ${username || 'there'},</p>
                    <p style="font-size: 14px; color: #ccc; line-height: 1.6; margin-bottom: 30px;">Someone asked to reset the password for this LUMINA account. The link below works once and expires in ${RESET_TTL_MINUTES} minutes.</p>
                    <div style="text-align: center;">
                        <a href="${resetLink}" style="display: inline-block; padding: 18px 40px; background-color: #00F0FF; color: #000000; text-decoration: none; font-weight: 900; border-radius: 15px; text-transform: uppercase; letter-spacing: 2px; font-size: 14px;">Set a new password</a>
                    </div>
                    <p style="color: #666; font-size: 12px; line-height: 1.6; margin-top: 30px;">If you did not ask for this, you can ignore this message. Your password stays as it is.</p>
                </div>
            </div>
        `
    };
}

router.post('/auth/forgot-password', forgotLimit, forgotAccountLimit, async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Email is required', code: 'auth_email_required' });

    const answer = { message: 'If that address has an account, a reset link is on its way.', code: 'reset_link_sent' };
    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT id, username, isVerified FROM users WHERE email = ?', [email]);
        if (users.length === 0 || !users[0].isVerified) {
            // Same answer as a real account, so nothing is leaked.
            return res.json(answer);
        }

        const token = uuidv4();
        await connection.execute(
            'UPDATE users SET resetToken = ?, resetTokenExpires = DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE id = ?',
            [token, RESET_TTL_MINUTES, users[0].id]
        );

        const resetLink = `${req.protocol}://${req.get('host')}/login.html?reset=${token}`;
        const mailOptions = resetMail(users[0].username, resetLink);
        mailOptions.to = email;
        try {
            await transporter.sendMail(mailOptions);
        } catch (mailErr) {
            // The token is stored either way; say so in the log rather than
            // pretending the mail went out.
            console.error(`Password reset mail to ${email} failed:`, mailErr.message);
        }

        res.json(answer);
    } catch (err) {
        console.error('Forgot Password Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.post('/auth/reset-password', resetLimit, async (req, res) => {
    const token = String(req.body.token || '').trim();
    const password = String(req.body.password || '');
    if (!token) return res.status(400).json({ error: 'Reset token is required', code: 'auth_reset_token_required' });
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters', code: 'auth_password_too_short' });

    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute(
            'SELECT id FROM users WHERE resetToken = ? AND resetTokenExpires IS NOT NULL AND resetTokenExpires > NOW()',
            [token]
        );
        if (users.length === 0) {
            return res.status(400).json({ error: 'This reset link is invalid or has expired. Ask for a new one.', code: 'auth_reset_link_invalid' });
        }

        const hashed = await bcrypt.hash(password, 10);
        // Clearing the token makes the link single-use. The stored password hash
        // changes too, which invalidates every existing session for this user.
        await connection.execute(
            'UPDATE users SET password = ?, resetToken = NULL, resetTokenExpires = NULL WHERE id = ?',
            [hashed, users[0].id]
        );

        res.json({ success: true, message: 'Password updated. You can sign in now.', code: 'password_updated' });
    } catch (err) {
        console.error('Reset Password Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// The activation screen is the last thing a new customer sees, and it used to be a
// bare browser default page in English whatever language the signup was made in.
// One styled page, written in the language carried by the request, is used for the
// success and for every way the link can fail, so no customer lands on a raw error.
function verifyPage(lang, kind, loginHref) {
    const ar = lang === 'ar';
    const login = loginHref || '/login.html';
    const copy = ar
        ? {
            okTitle: 'تم تفعيل حسابك',
            okBody: 'حسابك في LUMINA صار جاهزاً. يمكنك الدخول الآن.',
            badTitle: 'الرابط غير صالح',
            badBody: 'هذا الرابط منتهي أو مستخدم من قبل. اطلب رسالة تفعيل جديدة من صفحة الدخول.',
            login: 'الدخول إلى LUMINA',
            resend: 'اطلب رسالة تفعيل جديدة',
            dir: 'rtl'
        }
        : {
            okTitle: 'Your account is active',
            okBody: 'Your LUMINA account is ready. You can log in now.',
            badTitle: 'This link is not valid',
            badBody: 'It has expired or has already been used. Ask for a new verification email from the login page.',
            login: 'Log in to LUMINA',
            resend: 'Ask for a new verification email',
            dir: 'ltr'
        };
    const ok = kind === 'ok';
    const title = ok ? copy.okTitle : copy.badTitle;
    const body = ok ? copy.okBody : copy.badBody;
    const target = ok ? login : '/login.html';
    const label = ok ? copy.login : copy.resend;
    return '<!DOCTYPE html><html lang="' + (ar ? 'ar' : 'en') + '" dir="' + copy.dir + '"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<title>' + title + ' | LUMINA</title>' +
        '<style>' +
        'html,body{margin:0;padding:0;background:#050505;color:#fff;font-family:"Segoe UI",Tahoma,Arial,sans-serif;}' +
        '.wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:32px;}' +
        '.card{width:100%;max-width:520px;background:#0b0b0b;border:1px solid rgba(255,255,255,.08);border-radius:28px;padding:40px 32px;text-align:center;}' +
        '.mark{display:inline-block;letter-spacing:6px;font-weight:900;font-size:22px;color:#00F0FF;margin-bottom:28px;}' +
        'h1{font-size:22px;margin:0 0 14px;font-weight:800;}' +
        'p{color:#b9b9b9;line-height:1.9;margin:0 0 28px;font-size:15px;}' +
        'a.btn{display:inline-block;background:#00F0FF;color:#04141a;text-decoration:none;font-weight:900;padding:14px 30px;border-radius:16px;font-size:14px;}' +
        '.rule{height:1px;background:rgba(255,255,255,.06);margin:26px 0 18px;}' +
        '.fine{color:#666;font-size:11px;margin:0;}' +
        '</style></head><body><div class="wrap"><div class="card">' +
        '<div class="mark">LUMINA</div>' +
        '<h1>' + title + '</h1><p>' + body + '</p>' +
        '<a class="btn" href="' + target + '">' + label + '</a>' +
        '<div class="rule"></div><p class="fine">LUMINA</p>' +
        '</div></div></body></html>';
}

router.get('/auth/verify', async (req, res) => {
    const { token } = req.query;
    // A link with no token at all is a broken link, not a server fault. It gets the
    // same page a token that matches nothing gets, so a visitor never sees a 500
    // from an undefined parameter.
    if (!token || typeof token !== 'string' || !token.trim()) {
        return res.status(400).send(verifyPage(requestLanguage(req), 'invalid'));
    }
    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT id FROM users WHERE verificationToken = ?', [token]);
        
        if (users.length === 0) {
            return res.send(verifyPage(requestLanguage(req), 'invalid'));
        }

        await connection.execute('UPDATE users SET isVerified = 1, verificationToken = NULL WHERE verificationToken = ?', [token]);
        
        const login = authReturn.link('/login.html', req.query.return);
        res.send(verifyPage(requestLanguage(req), 'ok', login));
    } catch (err) {
        console.error('Verification Error:', err);
        res.status(500).send(verifyPage(requestLanguage(req), 'invalid'));
    } finally {
        if (connection) connection.release();
    }
});

// A signup whose verification mail never arrived had no way forward: the account
// existed, could not log in, and could not be verified again.
router.post('/auth/resend-verification', resendLimit, resendAccountLimit, async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Email is required', code: 'auth_email_required' });

    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT id, username, isVerified FROM users WHERE email = ?', [email]);

        // Nothing to resend for an address that is not waiting on verification.
        if (users.length === 0 || users[0].isVerified) {
            return res.json({ message: 'If that address is waiting for verification, a new link is on its way.', code: 'verification_resent' });
        }

        const token = uuidv4();
        await connection.execute('UPDATE users SET verificationToken = ? WHERE id = ?', [token, users[0].id]);

        const verificationLink = `${req.protocol}://${req.get('host')}/api/auth/verify?token=${token}${verificationReturn(req.body.returnTo)}`;
        try {
            await transporter.sendMail(verificationMail(users[0].username, email, verificationLink, requestLanguage(req)));
        } catch (mailErr) {
            console.error(`Verification mail to ${email} failed:`, mailErr.message);
            return res.status(502).json({ error: 'The verification email could not be sent right now. Try again in a moment.', code: 'auth_mail_failed' });
        }

        res.json({ message: 'If that address is waiting for verification, a new link is on its way.', code: 'verification_resent' });
    } catch (err) {
        console.error('Resend Verification Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.post('/auth/login', loginLimit, loginAccountLimit, async (req, res) => {
    console.log('--- Login Attempt ---');
    let connection;
    try {
        const { email, password } = req.body;
        console.log(`Email: ${email}`);
        
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT * FROM users WHERE email = ?', [email]);
        
        if (users.length === 0) {
            console.log('Error: Invalid credentials (email not found)');
            return res.status(401).json({ error: 'Invalid credentials', code: 'auth_invalid_credentials' });
        }

        const user = users[0];

        if (!user.isVerified) {
            console.log('Error: Account not verified');
            return res.status(403).json({ error: 'Please verify your email before logging in.', code: 'auth_email_unverified' });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        
        if (!isMatch) {
            console.log('Error: Invalid credentials (password mismatch)');
            return res.status(401).json({ error: 'Invalid credentials', code: 'auth_invalid_credentials' });
        }

        // Emergency Role Sync: ensure master admins hold the admin role. Moved
        // below the password check so an unauthenticated request cannot write.
        if (MASTER_ADMINS.includes(user.email.toLowerCase()) && user.role !== 'admin') {
            await connection.execute('UPDATE users SET role = "admin" WHERE id = ?', [user.id]);
            user.role = 'admin';
            console.log(`Synced admin role for master account: ${user.email}`);
        }
        
        if (!isSecretConfigured()) {
            // Fail closed and say why, rather than a 500 from inside the signer.
            return res.status(503).json({ error: 'Sign-in is temporarily unavailable: the session secret is not configured.', code: 'auth_unavailable' });
        }
        console.log('Login Successful!');
        setSessionCookie(res, user.id, user.password);
        delete user.password;
        res.json(user);
    } catch (err) {
        console.error('Login Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Sign out: clears the HttpOnly cookie, which JavaScript cannot touch.
router.post('/auth/logout', (req, res) => {
    clearSessionCookie(res);
    res.json({ success: true });
});

// Get Profile API
router.get('/auth/profile', requireAuth, async (req, res) => {
    let connection;
    try {
        const { id, email } = req.query;

        // The session decides whose profile this is. Another id or email is
        // honoured only for an administrator.
        let targetId = req.user.id;
        const wantsAnother = Boolean(id || email);
        if (wantsAnother && req.user.role !== 'admin') {
            const sameId = id && String(id) === String(req.user.id);
            const sameEmail = email && String(email).toLowerCase() === String(req.user.email).toLowerCase();
            if (!sameId && !sameEmail) {
                return res.status(403).json({ error: 'You can only read your own profile', code: 'auth_profile_own_only' });
            }
        }
        if (req.user.role === 'admin' && id) targetId = id;
        if (req.user.role === 'admin' && !id && email) {
            connection = await pool.getConnection();
            const [byEmail] = await connection.execute('SELECT id FROM users WHERE email = ?', [email]);
            if (byEmail.length === 0) return res.status(404).json({ error: 'User not found', code: 'auth_user_not_found' });
            targetId = byEmail[0].id;
        }

        if (!connection) connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT * FROM users WHERE id = ?', [targetId]);
        
        if (users.length === 0) return res.status(404).json({ error: 'User not found', code: 'auth_user_not_found' });
        
        const user = users[0];
        delete user.password;
        delete user.verificationToken;
        res.json(user);
    } catch (err) {
        console.error('Get Profile Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// The first-run guide is dismissed once per account. Only the session's own
// account is touched, and the value is a timestamp, not a client-supplied flag.
router.post('/auth/guide-seen', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.execute('UPDATE users SET guide_seen_at = NOW() WHERE id = ? AND guide_seen_at IS NULL', [req.user.id]);
        res.json({ ok: true });
    } catch (err) {
        console.error('Guide Seen Error:', err);
        res.status(500).json({ error: 'Could not save that', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// Update Profile API
router.patch('/auth/profile', requireAuth, upload.single('photo'), async (req, res) => {
    console.log('--- Profile Update Attempt ---');
    let connection;
    try {
        // Identity comes from the session. `email` is deliberately not updatable:
        // changing it would move product and order ownership to another address.
        const id = req.user.id;
        const { username, phone, address, bio } = req.body;
        
        let photo = null;
        if (req.file) {
            // Cloudinary returns the full URL in path, disk storage returns full local path
            photo = req.file.path.startsWith('http') ? req.file.path : `/uploads/${req.file.filename}`;
        }

        connection = await pool.getConnection();

        // Get current user data to check if phone/address are already set
        const [currentUsers] = await connection.execute('SELECT phone, address FROM users WHERE id = ?', [id]);
        if (currentUsers.length === 0) return res.status(404).json({ error: 'User not found', code: 'auth_user_not_found' });
        
        const currentUser = currentUsers[0];

        // Construct the update query dynamically
        let updateFields = [];
        let params = [];

        if (username !== undefined) {
            updateFields.push('username = ?');
            params.push(username);
        }
        if (bio !== undefined) {
            updateFields.push('bio = ?');
            params.push(bio);
        }
        if (phone !== undefined) {
            updateFields.push('phone = ?');
            params.push(phone);
        }
        if (address !== undefined) {
            updateFields.push('address = ?');
            params.push(address);
        }
        if (photo) {
            updateFields.push('photo = ?');
            params.push(photo);
        }

        if (updateFields.length === 0) {
            return res.json(currentUser);
        }

        let query = `UPDATE users SET ${updateFields.join(', ')} WHERE id = ?`;
        params.push(id);

        console.log('Executing query:', query);
        const [result] = await connection.execute(query, params);

        // Get updated user data
        const [updatedUsers] = await connection.execute('SELECT * FROM users WHERE id = ?', [id]);
        const user = updatedUsers[0];
        delete user.password;

        console.log('Profile Updated Successfully in Database!');
        res.json(user);
    } catch (err) {
        console.error('Profile Update Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- STRIPE SUBSCRIPTION ROUTES ---

// Create Checkout Session
router.post('/stripe/create-checkout-session', requireAuth, async (req, res) => {
    // No provider is configured yet, so this route can only fail. Say so instead
    // of letting a missing key turn into a 500 mid-flow.
    if (!stripe) {
        return res.status(503).json({ error: 'Card payments are not available yet.', code: 'checkout_unavailable' });
    }
    // The customer is the session user. Taking an id and an email from the body
    // let anyone open a subscription checkout against another account.
    const userId = req.user.id;
    const email = req.user.email;

    try {
        // 1. Get or create Stripe customer
        let connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT stripe_customer_id FROM users WHERE id = ?', [userId]);
        let stripeCustomerId = users[0]?.stripe_customer_id;

        if (!stripeCustomerId) {
            const customer = await stripe.customers.create({
                email: email,
                metadata: { userId: userId }
            });
            stripeCustomerId = customer.id;
            await connection.execute('UPDATE users SET stripe_customer_id = ? WHERE id = ?', [stripeCustomerId, userId]);
        }
        connection.release();

        // 2. Create Checkout Session
        const session = await stripe.checkout.sessions.create({
            customer: stripeCustomerId,
            payment_method_types: ['card'],
            line_items: [
                {
                    price_data: {
                        currency: 'usd',
                        product_data: {
                            name: 'LUMINA Premium Subscription',
                            description: 'Unlimited asset uploads and exclusive features',
                        },
                        unit_amount: 2999, // $29.99
                        recurring: {
                            interval: 'month',
                        },
                    },
                    quantity: 1,
                },
            ],
            mode: 'subscription',
            success_url: `${req.protocol}://${req.get('host')}/designer-portal.html?session_id={CHECKOUT_SESSION_ID}&status=success`,
            cancel_url: `${req.protocol}://${req.get('host')}/designer-portal.html?status=cancel`,
            metadata: {
                userId: userId.toString()
            }
        });

        res.json({ id: session.id, url: session.url });
    } catch (err) {
        console.error('Stripe Session Error:', err);
        fail(res, req, err);
    }
});

// Update Stripe Webhook to handle both
router.post('/stripe/webhook', async (req, res) => {
    // This is the only path that may mark an order paid, so it must never run
    // without a provider whose signature it can check.
    if (!stripe) {
        return res.status(503).send('Payments are not configured');
    }
    const sig = req.headers['stripe-signature'];
    let event;

    try {
        event = stripe.webhooks.constructEvent(req.rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
    } catch (err) {
        console.error('Webhook Signature Error:', err.message);
        return res.status(400).send('Webhook signature verification failed');
    }

    if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        
        if (session.metadata.type === 'order_payment') {
            // --- HANDLE PRODUCT ORDER ---
            const orderData = {
                user_email: session.metadata.user_email,
                total_amount: session.amount_total / 100,
                shipping: JSON.parse(session.metadata.shipping),
                items: JSON.parse(session.metadata.items),
                payment_method: 'Stripe Credit Card'
            };
            
            try {
                await processOrder(orderData, session.id, { paid: true });
                console.log(`Order processed via Webhook for ${orderData.user_email}`);
            } catch (err) {
                console.error('Webhook Order Processing Error:', err);
            }
        } else {
            // --- HANDLE SUBSCRIPTION (Default) ---
            const userId = session.metadata.userId;
            const customerId = session.customer;
            const subscriptionId = session.subscription;

            let connection;
            try {
                connection = await pool.getConnection();
                await connection.execute('UPDATE users SET subscription_tier = ? WHERE id = ?', ['premium', userId]);
                
                const subscription = await stripe.subscriptions.retrieve(subscriptionId);
                await connection.execute(
                    'INSERT INTO subscriptions (user_id, stripe_subscription_id, stripe_customer_id, plan_id, status, current_period_start, current_period_end) VALUES (?, ?, ?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?))',
                    [userId, subscriptionId, customerId, subscription.items.data[0].plan.id, subscription.status, subscription.current_period_start, subscription.current_period_end]
                );
                
                // Also log to transactions
                const [userRows] = await connection.execute('SELECT email FROM users WHERE id = ?', [userId]);
                if (userRows.length > 0) {
                    await connection.execute(
                        'INSERT INTO transactions (user_email, amount, payment_method, transaction_type) VALUES (?, ?, ?, ?)',
                        [userRows[0].email, session.amount_total / 100, 'Stripe Card', 'subscription']
                    );
                }

                console.log(`User ${userId} upgraded to Premium via Stripe!`);
            } catch (dbErr) {
                console.error('Webhook DB Error:', dbErr);
            } finally {
                if (connection) connection.release();
            }
        }
    }

    res.json({received: true});
});

// Update User Subscription Tier
router.post('/auth/update-tier', requireAdmin, async (req, res) => {
    const { userId, tier } = req.body;
    if (!['free', 'premium'].includes(tier)) {
        return res.status(400).json({ error: 'Unknown subscription tier', code: 'auth_tier_unknown' });
    }
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.execute('UPDATE users SET subscription_tier = ? WHERE id = ?', [tier, userId]);
        res.json({ success: true, tier });
    } catch (err) {
        console.error('Update Tier Error:', err);
        res.status(500).json({ error: 'Failed to update subscription tier', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// Update User Profile
router.post('/auth/profile/update', requireAuth, (req, res, next) => {
    upload.single('photo')(req, res, (err) => {
        if (err instanceof multer.MulterError) {
            return failUpload(res, req, err);
        } else if (err) {
            return fail(res, req, err);
        }
        next();
    });
}, async (req, res) => {
    // Identity comes from the session, not from the form body.
    const id = req.user.id;
    const { username, bio, phone, address } = req.body;

    let photoUrl = null;
    if (req.file) {
        photoUrl = req.file.path.startsWith('http') ? req.file.path : `/uploads/${req.file.filename}`;
    }

    let connection;
    try {
        connection = await pool.getConnection();
        
        let updateFields = [];
        let params = [];

        if (username !== undefined) {
            updateFields.push('username = ?');
            params.push(username || '');
        }
        if (bio !== undefined) {
            updateFields.push('bio = ?');
            params.push(bio || '');
        }
        if (phone !== undefined) {
            updateFields.push('phone = ?');
            params.push(phone || '');
        }
        if (address !== undefined) {
            updateFields.push('address = ?');
            params.push(address || '');
        }
        if (photoUrl) {
            updateFields.push('photo = ?');
            params.push(photoUrl);
        }

        if (updateFields.length === 0) {
            return res.json({ success: true, user: req.user });
        }

        let query = `UPDATE users SET ${updateFields.join(', ')} WHERE id = ?`;
        params.push(id);

        const [result] = await connection.execute(query, params);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'User not found or no changes made', code: 'auth_profile_no_change' });
        }

        const [updatedUser] = await connection.execute('SELECT * FROM users WHERE id = ?', [id]);
        delete updatedUser[0].password;
        
        res.json({ success: true, user: updatedUser[0] });
    } catch (err) {
        console.error('Profile Update Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- PRODUCT ROUTES ---
router.get('/products', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        // The designer's user id is what the contact route needs; the phone number
        // stays out of this public response.
        const [products] = await connection.execute(`
            SELECT p.*, u.id AS designer_id,
            (SELECT AVG(rating) FROM feedbacks WHERE product_id = p.id) as avg_rating
            FROM products p 
            LEFT JOIN users u ON p.designerEmail = u.email
            WHERE p.status = 'approved'
            ORDER BY p.id DESC
        `);
        // A piece uploaded by a test account is not for sale, whatever its status.
        const sellable = products.filter((row) => !isTestEmail(row.designerEmail));
        stripPrivateProductFields(sellable);
        res.json(sellable);
    } catch (err) {
        console.error('Get Products Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.post('/products', requireDesigner, uploadMiddleware, async (req, res) => {
    // The uploading designer is the session user, never the email in the body.
    const email = req.user.email;
    const { name, architect, price, location, size_s, size_m, size_l, size_xl, size_xxl, quantity, colors, description } = req.body;
    const priceNumber = Number(price);
    if (!Number.isFinite(priceNumber) || priceNumber <= 0) {
        return res.status(400).json({ error: 'Price must be a number greater than zero' });
    }
    // LUMINA publishes what a designer uploads under its own name, so the designer
    // affirms the images are theirs before anything is published. A listing without
    // the affirmation is refused rather than stored and fixed later.
    const rightsAffirmed = ['true', 'on', '1', 'yes'].includes(String(req.body.image_rights || '').toLowerCase());
    if (!rightsAffirmed) {
        return res.status(400).json({
            error: 'Before an upload, confirm that the images are your own work or licensed to you.',
            code: 'image_rights_required'
        });
    }
    console.log(`--- Product Upload Attempt: ${name} by ${architect} (${email}) ---`);
    
    let connection;
    try {
        connection = await pool.getConnection();
        
        // 1. Validate User and Limits
        const [users] = await connection.execute('SELECT * FROM users WHERE email = ? FOR UPDATE', [email]);
        if (users.length === 0) {
            console.log('Error: Designer not found in database');
            return res.status(404).json({ error: 'Designer not found', code: 'chat_designer_not_found' });
        }
        
        const user = users[0];
        console.log(`User found: ${user.username}, Role: ${user.role}, Tier: ${user.subscription_tier}`);

        // Check profile completion again on server side
        if (!user.phone || !user.address || !user.bio || !user.photo) {
            console.log('Error: Profile incomplete for upload');
            return res.status(403).json({ error: 'Please complete your profile (Phone, Address, Bio, and Photo) before uploading assets.' });
        }

        let productsUploadedToday = user.productsUploadedToday || 0;
        let lastUploadDate = user.lastUploadDate ? new Date(user.lastUploadDate) : null;
        let weeklyUploadCount = user.weeklyUploadCount || 0;
        let lastWeeklyReset = user.lastWeeklyReset ? new Date(user.lastWeeklyReset) : null;
        
        const now = new Date();
        const todayStr = now.toISOString().split('T')[0];
        
        // Reset daily if it's a new day
        if (!lastUploadDate || lastUploadDate.toISOString().split('T')[0] !== todayStr) {
            productsUploadedToday = 0;
            lastUploadDate = now;
        }
        
        // Reset weekly if it's been more than 7 days
        if (!lastWeeklyReset || (now - lastWeeklyReset) > 7 * 24 * 60 * 60 * 1000) {
            weeklyUploadCount = 0;
            lastWeeklyReset = now;
        }

        // Apply limits
        if (user.subscription_tier !== 'premium') {
            if (productsUploadedToday >= 10) {
                console.log('Error: Daily upload limit reached');
                return res.status(403).json({ error: 'Daily upload limit (10) reached for free tier' });
            }
            if (weeklyUploadCount >= 7) {
                console.log('Error: Weekly upload limit reached');
                return res.status(403).json({ error: 'Weekly upload limit (7) reached for free tier' });
            }
        }

        // 2. Handle Images
        if (!req.files || req.files.length === 0) {
            console.log('Error: No images uploaded');
            return res.status(400).json({ error: 'At least one image is required' });
        }

        const imageUrls = req.files.map(file => file.path.startsWith('http') ? file.path : `/uploads/${file.filename}`);
        const primaryImg = imageUrls[0];
        // Ensure we save all images in the 'images' column
        const imagesJson = JSON.stringify(imageUrls);

        // 3. Insert Product
        // The listing title is the design name on its own. It used to be
        // `${name} @ ${location || user.address}`, which put the designer's street
        // address into every listing title and therefore onto every public page the
        // name reaches. `location` is still accepted in the body so the existing
        // form keeps working; it is simply not published.
        const finalName = name;
        const dateStr = dates.dateLong(now, 'en');

        // How the piece is sold travels with the listing. A made-to-measure piece
        // is cut from the customer's sheet, so it must say how long that takes; a
        // stock piece has no lead time and no fit to choose. The insert below used
        // these three names without ever reading them, so every designer upload
        // died with a 500 before the row was written.
        const productType = String(req.body.product_type || '') === 'made_to_measure' ? 'made_to_measure' : 'stock';
        let leadTimeDays = null;
        if (productType === 'made_to_measure') {
            leadTimeDays = parseInt(req.body.lead_time_days, 10);
            if (!Number.isInteger(leadTimeDays) || leadTimeDays < 1 || leadTimeDays > 120) {
                return res.status(400).json({ error: 'A made-to-measure piece needs a lead time in days, between 1 and 120' });
            }
        }
        const fitOptions = productType === 'made_to_measure'
            ? (String(req.body.fit_options || '').trim().slice(0, 120) || 'slim,regular,relaxed,oversized')
            : null;
        // Which garment the piece is. A made-to-measure order needs the customer's
        // sheet for this garment, not for any sheet they happen to own.
        const garmentChoices = ['tshirt', 'shirt', 'trousers', 'dress'];
        const garmentType = garmentChoices.includes(String(req.body.garment_type || '').toLowerCase())
            ? String(req.body.garment_type).toLowerCase()
            : 'tshirt';
        
        console.log('--- Initializing Asset Upload Protocol V2 ---');
        console.log('Inserting product into database...');
        const [result] = await connection.execute(
            'INSERT INTO products (name, architect, price, date, img, images, isSold, status, designerEmail, size_s, size_m, size_l, size_xl, size_xxl, quantity, colors, description, product_type, lead_time_days, fit_options, image_rights_affirmed, image_rights_affirmed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [finalName, architect, priceNumber, dateStr, primaryImg, imagesJson, 0, 'pending', email, size_s || '', size_m || '', size_l || '', size_xl || '', size_xxl || '', parseInt(quantity) || 1, colors || '', description || '', productType, leadTimeDays, fitOptions, 1, now]
        );
        
        console.log(`Product inserted successfully with ID: ${result.insertId}`);

        // The garment travels with the listing when the column is there. Set after
        // the insert so a deployment that has not run the schema guard yet still
        // accepts the upload, with the t-shirt default.
        try {
            await connection.execute('UPDATE products SET garment_type = ? WHERE id = ?', [garmentType, result.insertId]);
        } catch (garmentErr) {
            console.error('Could not store the garment type on product ' + result.insertId + ':', garmentErr.message);
        }

        // 4. Update User Stats
        productsUploadedToday++;
        weeklyUploadCount++;
        
        await connection.execute(
            'UPDATE users SET productsUploadedToday = ?, lastUploadDate = ?, weeklyUploadCount = ?, lastWeeklyReset = ? WHERE id = ?',
            [productsUploadedToday, lastUploadDate, weeklyUploadCount, lastWeeklyReset, user.id]
        );

        const [updatedUsers] = await connection.execute('SELECT * FROM users WHERE id = ?', [user.id]);
        const updatedUser = updatedUsers[0];
        delete updatedUser.password;

        res.status(201).json({
            success: true,
            product: {
                id: result.insertId,
                name: finalName,
                architect,
                price,
                img: primaryImg,
                status: 'pending'
            },
            user: updatedUser
        });

    } catch (err) {
        // The detail, which can include a filesystem path, is logged and not returned.
        console.error('Product Upload Critical Error:', err);
        res.status(500).json({ error: 'The upload could not be completed. Please try again.', code: 'server_error' });
    } finally {
        if (connection) connection.release();
    }
});

// Server-side Workers AI image generation. Credentials are environment-only.
const AI_IMAGE_ACCOUNT_ID = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
const AI_IMAGE_API_TOKEN = (process.env.CLOUDFLARE_API_TOKEN || '').trim();

// Five images an hour per account, fifteen per address. The count used to live in a
// Map in this process: a cold start emptied it, every instance kept its own, and a
// caller only had to wait for a new instance. It is counted in the database now.
const aiImageUserLimit = rateLimit.limiter({
    name: 'ai-image-user', limit: 5, windowSeconds: 3600,
    keys: userKey,
    message: 'Image limit reached. Try again in about an hour.'
});
const aiImageIpLimit = rateLimit.limiter({
    name: 'ai-image-ip', limit: 15, windowSeconds: 3600,
    keys: (req) => [ipKey(req)],
    message: 'Image limit reached from this connection. Try again in about an hour.'
});

// Exposes only a boolean, never credential values; lets the studio diagnose
// deployment environment configuration without weakening its generation auth.
router.get('/ai-image/status', (req, res) => {
    res.json({ configured: Boolean(AI_IMAGE_ACCOUNT_ID && AI_IMAGE_API_TOKEN) });
});

router.post('/ai-image', requireAuth, aiImageUserLimit, aiImageIpLimit, (req, res, next) => {
    const rawPrompt = typeof req.body.prompt === 'string' ? req.body.prompt.trim() : '';
    const prompt = rawPrompt.replace(/(?:^|\s)--(?:ar|aspect|v|version|style|quality|q|stylize|s|chaos|seed|no|iw|image-weight|tile|niji|stop|weird|exp|p|repeat|r)(?:\s+[^\s]+)?/gi, ' ').replace(/\s+/g, ' ').trim();
    if (!prompt) return res.status(400).json({ error: 'A prompt is required.', code: 'empty_prompt' });
    if (prompt.length > 500) return res.status(400).json({ error: 'Prompt must be 500 characters or fewer.', code: 'prompt_too_long' });
    req.aiImagePrompt = prompt;
    next();
}, async (req, res) => {
    const prompt = req.aiImagePrompt;
    if (!AI_IMAGE_ACCOUNT_ID || !AI_IMAGE_API_TOKEN) {
        return res.status(503).json({ error: 'Cloudflare image generation is not configured; Pollinations fallback will be used.', code: 'not_configured' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    try {
        const upstream = await fetch(`https://api.cloudflare.com/client/v4/accounts/${AI_IMAGE_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${AI_IMAGE_API_TOKEN}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt, steps: 4 }),
            signal: controller.signal
        });
        const data = await upstream.json().catch(() => null);
        const encoded = data && data.result && data.result.image;
        if (!upstream.ok || !encoded) {
            const upstream429 = upstream.status === 429;
            console.error('Workers AI generation failed:', upstream.status, data && data.errors && data.errors[0] ? data.errors[0].code : 'no-detail');
            return res.status(upstream429 ? 429 : 502).json({
                error: upstream429 ? 'Image provider rate limit reached.' : 'Image provider could not generate this design.',
                code: upstream429 ? 'upstream_rate_limited' : 'provider_failed'
            });
        }
        res.json({ image: `data:image/jpeg;base64,${encoded}`, model: '@cf/black-forest-labs/flux-1-schnell' });
    } catch (error) {
        const timedOut = error && error.name === 'AbortError';
        res.status(502).json({ error: timedOut ? 'Image provider timed out.' : 'Image provider is temporarily unavailable.', code: timedOut ? 'upstream_timeout' : 'provider_unavailable' });
    } finally {
        clearTimeout(timeout);
    }
});

// --- AI IMAGE GENERATION ---
// Cloudflare Workers AI on its free tier, called from the server so the token
// never reaches the browser. The free allowance is about 10,000 neurons a day,
// which is roughly 58 images at 1024px. Without both env values the route says
// so and the studio uses the explicit Pollinations fallback.
// --- AI PRODUCT ROUTES ---
// The studio generates its images in the browser as blob: URLs, which stop
// working as soon as that tab is closed. A listing published straight from one
// stored "blob:https://.../uuid" and the storefront card had nothing to show.
// This stores the bytes first and returns a URL that survives the session.
router.post('/ai/persist-image', requireDesigner, (req, res, next) => {
    upload.single('image')(req, res, (err) => {
        if (err instanceof multer.MulterError) {
            return failUpload(res, req, err);
        }
        if (err) {
            return fail(res, req, err);
        }
        next();
    });
}, (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'An image file is required' });
    }
    const url = req.file.path && req.file.path.startsWith('http')
        ? req.file.path
        : `/uploads/${req.file.filename}`;
    res.status(201).json({ url });
});

router.post('/ai/publish', requireDesigner, async (req, res) => {
    let connection;
    try {
        // The design belongs to the session user, not to the email in the body.
        const email = req.user.email;
        const { name, architect, price, img, description } = req.body;

        // A blob:/data: URL only lives inside the browser tab that made it. Stored
        // as-is it gave the storefront an empty image frame, so ask the client to
        // save the image first.
        if (!img || /^(blob|data):/i.test(String(img))) {
            return res.status(400).json({ error: 'The design image has to be saved before publishing. Please publish again.' });
        }

        connection = await pool.getConnection();

        const newProduct = {
            name: name,
            architect: architect || 'LUMINA AI',
            price: parseFloat(price),
            date: dates.dateLong(new Date(), 'en'),
            img: img,
            isSold: 0,
            status: 'approved',
            designerEmail: email,
            size_s: 'Available',
            size_m: 'Available',
            size_l: 'Available',
            size_xl: 'Available',
            size_xxl: 'Available',
            description: description || '',
            isAI: 1
        };

        const [result] = await connection.execute(
            'INSERT INTO products (name, architect, price, date, img, isSold, status, designerEmail, size_s, size_m, size_l, size_xl, size_xxl, description, isAI) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [newProduct.name, newProduct.architect, newProduct.price, newProduct.date, newProduct.img, newProduct.isSold, newProduct.status, newProduct.designerEmail, newProduct.size_s, newProduct.size_m, newProduct.size_l, newProduct.size_xl, newProduct.size_xxl, newProduct.description, newProduct.isAI]
        );
        
        res.status(201).json({ id: result.insertId, ...newProduct });
    } catch (err) {
        console.error('AI Product Publish Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/ai/products', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [products] = await connection.execute("SELECT * FROM products WHERE isAI = 1 AND status = 'approved'");
        // Same rule as the main product list: an unpublished listing is not public, and a
        // piece from a test account is not for sale whatever its status.
        const sellable = products.filter((row) => !isTestEmail(row.designerEmail));
        stripPrivateProductFields(sellable);
        res.json(sellable);
    } catch (err) {
        console.error('Get AI Products Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Keyed by the designer's id. It used to take the address, which put a designer's
// email in a public URL as well as in the payload; the address is resolved here.
router.get('/products/designer/:designerId', async (req, res) => {
    let connection;
    try {
        const designerId = parseInt(req.params.designerId, 10);
        if (!Number.isInteger(designerId)) {
            return res.status(400).json({ error: 'A designer id is required' });
        }
        connection = await pool.getConnection();
        const [designers] = await connection.execute(
            'SELECT id, email FROM users WHERE id = ? AND role = \'designer\'',
            [designerId]
        );
        if (designers.length === 0) {
            return res.status(404).json({ error: 'Designer not found', code: 'chat_designer_not_found' });
        }
        const designerEmail = designers[0].email;
        // The owner and an administrator see every status. Everyone else sees
        // only approved products, so pending uploads are not public.
        const seesAll = req.user && (req.user.role === 'admin' || Number(req.user.id) === designerId);
        const [products] = await connection.execute(
            seesAll
                ? 'SELECT * FROM products WHERE designerEmail = ? ORDER BY id DESC'
                : "SELECT * FROM products WHERE designerEmail = ? AND status = 'approved' ORDER BY id DESC",
            [designerEmail]
        );
        stripPrivateProductFields(products);
        res.json(products);
    } catch (err) {
        console.error('Get Designer Products Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.patch('/products/:id/sell', requireAuth, async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT designerEmail FROM products WHERE id = ?', [id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Product not found', code: 'cart_product_not_found' });
        if (req.user.role !== 'admin' && rows[0].designerEmail !== req.user.email) {
            return res.status(403).json({ error: 'You can only change your own assets' });
        }
        // Finalize Transaction sells one piece, not the whole listing. A designer
        // with five of a jacket who sold one had the listing marked sold, and the
        // other four could not be bought. The read and the decrement run in one
        // transaction so the row lock holds until the update is done.
        await connection.beginTransaction();
        const [current] = await connection.execute('SELECT quantity, isSold FROM products WHERE id = ? FOR UPDATE', [id]);
        if (current[0].isSold || current[0].quantity <= 0) {
            await connection.rollback();
            return res.status(400).json({ error: 'This piece is already sold out' });
        }
        // The remainder is computed here, not in the statement: MySQL evaluates a
        // second assignment in a SET against the value the first one just wrote, so
        // `isSold = CASE WHEN quantity - 1 <= 0` read the decremented count and marked
        // a two-unit piece sold after its first sale.
        const remaining = Math.max(0, Number(current[0].quantity) - 1);
        await connection.execute(
            'UPDATE products SET quantity = ?, isSold = ? WHERE id = ?',
            [remaining, remaining <= 0 ? 1 : 0, id]
        );
        await connection.commit();
        res.json({ success: true });
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Sell Product Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Rename a listing. The title is the only field this touches, and the rule is the
// one delete uses: the piece's designer, or an admin. Titles were once stored with
// the designer's street address appended ("<design> @ <address>"), so this is also
// how a title that already carries one gets corrected without touching SQL.
router.put('/products/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        // One line, trimmed, 1 to 120 characters. Control characters and newlines are
        // folded to spaces rather than rejected, so a pasted title still saves, and
        // an all-whitespace name is refused instead of blanking the listing.
        const raw = typeof req.body.name === 'string' ? req.body.name : '';
        const name = raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!name) {
            return res.status(400).json({ error: 'A product name is required', code: 'name_required' });
        }
        if (name.length > 120) {
            return res.status(400).json({ error: 'A product name cannot be longer than 120 characters', code: 'name_too_long' });
        }

        // The description is optional here: a call that sends only a name still works,
        // and a description that is sent is held to the same rule the upload form uses.
        let description = null;
        if (typeof req.body.description === 'string') {
            description = req.body.description.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ').replace(/\r\n/g, '\n').trim();
            if (description.length < 20) {
                return res.status(400).json({ error: 'A description needs at least 20 characters', code: 'description_too_short' });
            }
            if (description.length > 2000) {
                return res.status(400).json({ error: 'A description cannot be longer than 2000 characters', code: 'description_too_long' });
            }
        }

        connection = await pool.getConnection();
        const [products] = await connection.execute('SELECT designerEmail FROM products WHERE id = ?', [id]);
        if (products.length === 0) return res.status(404).json({ error: 'Product not found', code: 'cart_product_not_found' });

        const isAdmin = req.user.role === 'admin';
        if (!isAdmin && products[0].designerEmail !== req.user.email) {
            return res.status(403).json({ error: 'Unauthorized: you can only rename your own assets.' });
        }

        const descriptionAr = typeof req.body.description_ar === 'string'
            ? (req.body.description_ar.trim() || null)
            : undefined;
        if (description === null && descriptionAr === undefined) {
            await connection.execute('UPDATE products SET name = ? WHERE id = ?', [name, id]);
        } else if (description === null) {
            await connection.execute('UPDATE products SET name = ?, description_ar = ? WHERE id = ?', [name, descriptionAr, id]);
        } else if (descriptionAr === undefined) {
            await connection.execute('UPDATE products SET name = ?, description = ? WHERE id = ?', [name, description, id]);
        } else {
            await connection.execute('UPDATE products SET name = ?, description = ?, description_ar = ? WHERE id = ?', [name, description, descriptionAr, id]);
        }
        const [rows] = await connection.execute('SELECT * FROM products WHERE id = ?', [id]);
        const updated = rows[0];
        // Same rule as the public list: the owner's address and phone stay private.
        delete updated.designerEmail;
        delete updated.phone;
        console.log(`Product ${id} renamed by ${req.user.email}`);
        res.json(updated);
    } catch (err) {
        console.error('Rename Product Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.delete('/products/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        
        connection = await pool.getConnection();
        
        // Check if product exists and who owns it
        const [products] = await connection.execute('SELECT designerEmail, img, images FROM products WHERE id = ?', [id]);
        if (products.length === 0) return res.status(404).json({ error: 'Product not found', code: 'cart_product_not_found' });
        
        const product = products[0];
        
        // Authorization check: must be the owner or an admin, from the session
        const isAdmin = req.user.role === 'admin';
        if (!isAdmin && product.designerEmail !== req.user.email) {
            return res.status(403).json({ error: 'Unauthorized: You can only delete your own architectural assets.' });
        }

        // A specification belongs to its listing. Deleting the listing without it is
        // how an orphan row appears, so it goes in the same breath.
        let specsRemoved = 0;
        try {
            const [specs] = await connection.execute('DELETE FROM design_specs WHERE product_id = ?', [id]);
            specsRemoved = specs.affectedRows;
        } catch (specErr) {
            console.error('Could not remove the specification for product ' + id + ': ' + specErr.message);
        }
        await connection.execute('DELETE FROM products WHERE id = ?', [id]);
        // The listing's images go with the listing. No order row points at them: an
        // order keeps the piece name and the price it was placed at.
        const imagesRemoved = await media.destroyAll(media.productImageUrls(product));
        console.log(`Product ${id} purged from grid by ${req.user.email}`);
        res.json({ success: true, message: 'Asset purged successfully', specifications_removed: specsRemoved, images_removed: imagesRemoved });
    } catch (err) {
        console.error('Delete Product Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- NOTIFICATIONS & AI CONTACT ---
router.post('/notifications/ai-contact', requireAuth, async (req, res) => {
    let connection;
    try {
        const user_email = req.user.email;
        const { designer_id, product_img, product_name, message } = req.body;
        connection = await pool.getConnection();

        // The designer is identified by id and the address is looked up here, so no
        // page has to hold a designer's email.
        if (!designer_id) {
            return res.status(400).json({ error: 'A designer is required', code: 'chat_designer_required' });
        }
        const [designerRows] = await connection.execute('SELECT email FROM users WHERE id = ? AND role = \'designer\'', [designer_id]);
        if (designerRows.length === 0) {
            return res.status(404).json({ error: 'Designer not found', code: 'chat_designer_not_found' });
        }
        const designer_email = designerRows[0].email;

        // Create table if not exists (using TEXT for URLs to prevent "Data too long" errors)
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS notifications (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_email VARCHAR(255),
                designer_email VARCHAR(255),
                product_img TEXT,
                product_name TEXT,
                message TEXT,
                status VARCHAR(50) DEFAULT 'unread',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Force update columns if they exist as VARCHAR to prevent data truncation errors
        try {
            await connection.execute('ALTER TABLE notifications MODIFY COLUMN product_img TEXT');
            await connection.execute('ALTER TABLE notifications MODIFY COLUMN product_name TEXT');
        } catch (alterErr) {
            // Table might not exist yet or columns already TEXT, ignore
        }

        await connection.execute(
            'INSERT INTO notifications (user_email, designer_email, product_img, product_name, message) VALUES (?, ?, ?, ?, ?)',
            [user_email, designer_email, product_img, product_name, message]
        );

        res.json({ success: true });
    } catch (err) {
        console.error('AI Contact Notification Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- SUBSCRIPTION ROUTES ---
router.post('/auth/upgrade', requireAdmin, async (req, res) => {
    let connection;
    try {
        const { email, amount, payment_method } = req.body;
        connection = await pool.getConnection();
        
        // Check if user is a designer
        const [users] = await connection.execute('SELECT role FROM users WHERE email = ?', [email]);
        if (users.length === 0) return res.status(404).json({ error: 'User not found', code: 'auth_user_not_found' });
        if (users[0].role !== 'designer') {
            return res.status(403).json({ error: 'Only designers can upgrade to premium.', code: 'auth_designers_only' });
        }

        await connection.beginTransaction();

        // 1. Upgrade User
        await connection.execute("UPDATE users SET subscription_tier = 'premium' WHERE email = ?", [email]);
        
        // 2. Log Transaction
        await connection.execute(
            'INSERT INTO transactions (user_email, amount, payment_method, transaction_type) VALUES (?, ?, ?, ?)',
            [email, amount || 29.00, payment_method || 'Credit Card', 'subscription']
        );

        await connection.commit();

        const [updatedUsers] = await connection.execute('SELECT * FROM users WHERE email = ?', [email]);
        const user = updatedUsers[0];
        delete user.password;
        
        res.json({ success: true, user });
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Upgrade Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Helper to process orders (Shared between direct API and Webhook)

// The receipt a customer reading Arabic receives. Same facts as the English one,
// written in Arabic from the start: the order number, what is in it, what it costs,
// and where it is going. A simulated payment says so at the top, in Arabic, because
// that banner is the one line that must not be missed.
function arabicOrderMail({ orderId, items, total, shipping, simulated }) {
    const money = (value) => 'EGP ' + Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const rows = (items || []).map((item) => `
                <tr>
                    <td style="padding: 10px 0; color: #eee; font-size: 14px; text-align: right;">${item.product_name || ''}${Number(item.quantity) > 1 ? ' × ' + Number(item.quantity) : ''}</td>
                    <td style="padding: 10px 0; color: #aaa; font-size: 14px; text-align: left; white-space: nowrap;">${money(Number(item.price) * (Number(item.quantity) || 1))}</td>
                </tr>`).join('');
    return {
        from: `"LUMINA" <${process.env.EMAIL_USER}>`,
        to: shipping && shipping.email ? shipping.email : undefined,
        subject: (simulated ? '[دفع تجريبي] ' : '') + 'تم تسجيل طلبك رقم ' + orderId,
        text: `تم تسجيل طلبك في LUMINA برقم ${orderId}. الإجمالي ${money(total)}.` + (simulated ? ' هذا دفع تجريبي ولم يُخصم أي مبلغ.' : ''),
        html: `
                <div dir="rtl" style="background: #050505; color: white; padding: 40px; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; text-align: right; border: 1px solid #1a1a1a;">
                    ${simulated ? '<div style="background: #FFD700; color: #000; padding: 14px; font-weight: 900; font-size: 13px; margin-bottom: 24px; text-align: center;">دفع تجريبي: لم يُخصم أي مبلغ</div>' : ''}
                    <div style="text-align: center; margin-bottom: 28px;">
                        <h1 style="color: #00F0FF; font-size: 38px; font-weight: 900; letter-spacing: 3px; margin: 0;">LUMINA</h1>
                    </div>
                    <div style="background: #0a0a0a; border: 1px solid #1a1a1a; padding: 30px; border-radius: 24px; max-width: 600px; margin: 0 auto;">
                        <h2 style="margin: 0 0 6px; color: #fff; font-size: 22px;">تم تسجيل طلبك</h2>
                        <p style="color: #888; font-size: 13px; margin: 0 0 22px;">رقم الطلب: <span style="color: #00F0FF; font-family: monospace; direction: ltr; display: inline-block;">${orderId}</span></p>
                        <p style="color: #bbb; font-size: 14px; line-height: 1.9; margin: 0 0 22px;">وصلنا طلبك، وسنراجعه قبل أن يبدأ التنفيذ. تابع حالته من حسابك في أي وقت.</p>
                        <table style="width: 100%; border-collapse: collapse; border-top: 1px solid #1a1a1a; border-bottom: 1px solid #1a1a1a;">
                            ${rows}
                        </table>
                        <div style="display: flex; justify-content: space-between; padding-top: 18px;">
                            <span style="color: #888; font-size: 14px;">الإجمالي</span>
                            <strong style="color: #00F0FF; font-size: 22px;">${money(total)}</strong>
                        </div>
                    </div>
                    <div style="max-width: 600px; margin: 24px auto 0; color: #888; font-size: 13px; line-height: 1.9;">
                        <p style="margin: 0 0 6px; color: #666;">التوصيل</p>
                        <p style="margin: 0;">${(shipping && shipping.name) || ''}<br>${(shipping && shipping.address) || ''}<br>${(shipping && shipping.phone) || ''}</p>
                    </div>
                    <div style="margin-top: 36px; padding-top: 20px; border-top: 1px solid #1a1a1a; text-align: center;">
                        <p style="color: #444; font-size: 11px; margin: 0;">هذه رسالة تلقائية من LUMINA.</p>
                    </div>
                </div>
            `
    };
}

async function processOrder(orderData, stripeSessionId = null, { paid = false, simulated = false } = {}) {
    const { order_id, user_email, shipping, items, customer_note } = orderData;
    // One id for the dedup check, the row and the mail. It has to exist before the
    // dedup query binds it: an undefined order_id made mysql2 throw "Bind parameters
    // must not contain undefined", which is what turned every direct order into a 500.
    const finalOrderId = order_id || `LUM-STR-${Date.now().toString(36).toUpperCase()}`;
    // Whether money was taken is decided by the caller that verified it, never by
    // the order payload. The Stripe webhook passes paid: true after checking the
    // signature of a completed checkout session. The simulate-payment route passes
    // simulated: true, and only while SIMULATED_PAYMENT is on. A simulated order is
    // confirmed so the rest of the site behaves as it would after a real payment,
    // but it carries the marker everywhere so it can never read as money.
    const orderStatus = (paid || simulated) ? 'confirmed' : 'pending';
    const paymentMethod = simulated
        ? SIMULATED_PAYMENT_METHOD
        : (paid ? (orderData.payment_method || 'Stripe Card') : 'Not collected');
    let connection;
    try {
        connection = await pool.getConnection();

        // Check if order already exists (Deduplication)
        const [existingOrders] = await connection.execute('SELECT id FROM orders WHERE order_id = ? OR (stripe_session_id = ? AND stripe_session_id IS NOT NULL)', [finalOrderId, stripeSessionId || null]);
        if (existingOrders.length > 0) {
            console.log(`Duplicate Order ignored: ${order_id || stripeSessionId}`);
            return { success: true, message: 'Order already processed', id: existingOrders[0].id };
        }

        await connection.beginTransaction();

        // Price authority. The prices and the total in the request are ignored:
        // every unit price is read from the products table here, and the total is
        // recomputed from the shared shipping and tax constants.
        if (!Array.isArray(items) || items.length === 0) {
            throw badRequest('Order has no items', 'order_empty_cart');
        }
        if (!shipping || !shipping.name || !shipping.phone || !shipping.address) {
            throw badRequest('Order is missing shipping details', 'order_missing_shipping');
        }

        const resolvedItems = [];
        for (const item of items) {
            const productId = parseInt(item.id, 10);
            const quantity = parseInt(item.quantity, 10);
            if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
                throw badRequest('Invalid order item', 'order_item_invalid');
            }
            // FOR UPDATE holds the row for the rest of this transaction, so a second
            // order for the same piece waits here and then sees isSold/quantity after
            // the first order has taken it, instead of both passing the check.
            const [rows] = await connection.execute(
                'SELECT id, name, price, architect, designerEmail, status, isSold, quantity, product_type FROM products WHERE id = ? FOR UPDATE',
                [productId]
            );
            if (rows.length === 0) throw badRequest(`Product ${productId} not found`, 'order_product_gone');
            const product = rows[0];
            if (product.status !== 'approved' || product.isSold) {
                throw badRequest(`"${product.name}" is no longer available`, 'order_product_gone', { product: product.name });
            }
            // A NULL quantity comes from a row created before the column existed.
            // Those pieces were on sale as single items, so they count as one rather
            // than zero, which would make a migrated piece look sold on arrival.
            const availableQuantity = product.quantity === null ? 1 : Number(product.quantity);
            if (availableQuantity < quantity) {
                throw badRequest(`"${product.name}" has only ${availableQuantity} left`, 'order_stock_short', { product: product.name, left: availableQuantity });
            }
            // Which garment this piece is decides which sheet the customer needs.
            // Read on its own so an order cannot fail in the moment before the
            // column exists on a fresh deploy: the t-shirt default is what the
            // sheet rules already assumed for every listing until today.
            let garmentType = 'tshirt';
            try {
                const [garmentRows] = await connection.execute('SELECT garment_type FROM products WHERE id = ?', [productId]);
                if (garmentRows.length > 0 && garmentRows[0].garment_type) garmentType = garmentRows[0].garment_type;
            } catch (garmentErr) {
                console.error('Could not read the product garment type, using the default:', garmentErr.message);
            }
            resolvedItems.push({
                id: product.id,
                name: product.name,
                architect: product.architect,
                designerEmail: product.designerEmail,
                price: Number(product.price),
                quantity: quantity,
                // The count as it stood before this order takes anything, read under
                // the row lock.
                quantityBefore: availableQuantity,
                selected_size: item.selected_size || null,
                selected_color: item.selected_color || null,
                // Whether this piece is cut from a sheet, decided by the listing and
                // not by the request.
                product_type: product.product_type || 'stock',
                garment_type: garmentType,
                measurement_profile_id: item.measurement_profile_id || null
            });
        }

        const subtotal = resolvedItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        const total_amount = Math.round((subtotal + SHIPPING_FLAT + (subtotal * TAX_RATE)) * 100) / 100;

        // A made-to-measure piece cannot be ordered from a sheet that is missing,
        // belongs to somebody else, is for another garment, or was never submitted.
        // The sheet is held under the same transaction as the order, so the numbers
        // that get cut are the ones that were checked here.
        const sheetsByItem = {};
        const specsByItem = {};
        for (const item of resolvedItems) {
            if (item.product_type !== 'made_to_measure') continue;
            const ready = await measurementReady(connection, user_email, item.measurement_profile_id, item.garment_type);
            if (!ready.ok) throw badRequest(ready.error, ready.code || 'measure_sheet_required');
            sheetsByItem[item.id] = ready.sheet;
            // A piece with a published production specification can only be ordered
            // against a version this customer approved. Listings without one behave
            // exactly as before, so nothing already on sale is blocked by this.
            const spec = await approvedSpecFor(connection, item.id, user_email);
            if (spec.error) throw badRequest('Review and approve the current version of the production specification for this piece, then place the order again. The approve button is on the piece page.', 'order_spec_unapproved');
            if (spec.spec_id) specsByItem[item.id] = spec;
        }

        // A designer may cap how many pieces they will make at once, or pause new
        // orders entirely. A made-to-measure piece is work somebody has to do, so it
        // is checked here, before the order row exists, against the count of pieces
        // that studio already has in hand. Stock pieces ship from the shelf and are
        // not part of the cap.
        const requestedByDesigner = {};
        for (const item of resolvedItems) {
            if (item.product_type !== 'made_to_measure' || !item.designerEmail) continue;
            const key = String(item.designerEmail).toLowerCase();
            requestedByDesigner[key] = (requestedByDesigner[key] || 0) + item.quantity;
        }
        for (const [designerEmail, requestedPieces] of Object.entries(requestedByDesigner)) {
            const blocked = await designerWorkspace.capacityBlockReason(connection, designerEmail, requestedPieces);
            if (blocked) throw badRequest(blocked, 'order_designer_capacity');
        }

        // Half now, half before the balance is due. Recorded as money owed, not
        // money taken: deposit_paid stays 0 until a payment sets it, and the cutting
        // table will not open before it does.
        const mtmSubtotal = resolvedItems
            .filter((item) => item.product_type === 'made_to_measure')
            .reduce((sum, item) => sum + (item.price * item.quantity), 0);
        const deposit_amount = Math.round(mtmSubtotal * MTM_DEPOSIT_RATE * 100) / 100;
        const balance_amount = Math.round((total_amount - deposit_amount) * 100) / 100;

        // 1. Insert into orders table
        const [orderResult] = await connection.execute(
            'INSERT INTO orders (order_id, user_email, total_amount, payment_method, shipping_name, shipping_phone, shipping_address, stripe_session_id, status, payment_simulated, deposit_amount, balance_amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [finalOrderId, user_email, total_amount, paymentMethod, shipping.name, shipping.phone, shipping.address, stripeSessionId, orderStatus, simulated ? 1 : 0, deposit_amount, balance_amount]
        );

        const internalOrderId = orderResult.insertId;

        // An order placed by one of our own accounts is ours from the moment it exists,
        // not from the next time somebody runs the marking pass. The same rule decides,
        // so the pass and this cannot disagree; the pass stays as the backstop for rows
        // that predate the column or were written another way.
        try {
            const [fresh] = await connection.execute(
                'SELECT id, user_email, payment_method, status, created_at FROM orders WHERE id = ?',
                [internalOrderId]
            );
            const reason = testOrders.testReason(fresh[0]);
            if (reason) {
                await connection.execute(
                    'UPDATE orders SET is_test_order = 1, test_order_reason = ?, test_marked_by = ?, test_marked_at = NOW() WHERE id = ?',
                    [reason, 'automatic at checkout', internalOrderId]
                );
            }
        } catch (markErr) {
            // A missing column on an old database must not cost the customer an order.
            console.error('Auto-mark test order failed for ' + internalOrderId + ': ' + markErr.message);
        }

        // The optional note the customer left at checkout belongs to the order, not to
        // one payment path: it used to be written only on the unpaid Stripe branch,
        // which this deployment never takes.
        if (customer_note) {
            await connection.execute('UPDATE orders SET customer_note = ? WHERE id = ?', [String(customer_note).slice(0, 500), internalOrderId]);
        }

        // 2. Insert items into order_items table
        const designerItems = {}; // Map of designerEmail -> array of items
        let itemsHtml = '';

        for (const item of resolvedItems) {
            const architect = item.architect || 'Unknown';
            const designerEmail = item.designerEmail;
            
            if (designerEmail) {
                if (!designerItems[designerEmail]) designerItems[designerEmail] = [];
                designerItems[designerEmail].push({ ...item, architect });
            }

            const [itemResult] = await connection.execute(
                'INSERT INTO order_items (order_id, product_id, product_name, price, quantity, architect, designerEmail, selected_size, selected_color, measurement_profile_id, sheet_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [internalOrderId, item.id, item.name, item.price, item.quantity, architect, designerEmail, item.selected_size, item.selected_color,
                    item.measurement_profile_id || null,
                    item.product_type === 'made_to_measure' ? 'pending' : 'cleared']
            );

            // Which specification version this piece was ordered against. Written
            // after the row exists, and only when the columns are there, so an order
            // never fails on a deployment that has not run the schema guard yet.
            // The estimate this piece was ordered on, computed from the specification
            // the customer approved and stored on the order so the actual cost can be
            // compared with it later. A missing input stores "price on request" with
            // the reason rather than a number nobody can defend.
            if (item.product_type === 'made_to_measure') {
                try {
                    const spec = specsByItem[item.id] || {};
                    const fields = spec.fields || {};
                    const estimate = await pricingRoutes.estimateForItem(connection, {
                        materialId: spec.material_id || null,
                        metres: fields.fabric_metres,
                        printing: fields.printing || 'none',
                        quantity: item.quantity,
                        designFee: fields.design_fee,
                        delivery: item.quantity === 1 ? SHIPPING_FLAT : SHIPPING_FLAT * item.quantity
                    });
                    await pricingRoutes.recordEstimate(connection, {
                        orderId: internalOrderId,
                        orderItemId: itemResult.insertId,
                        estimate: estimate
                    });
                } catch (pricingErr) {
                    console.error('Could not record the estimate for item ' + itemResult.insertId + ':', pricingErr.message);
                }
            }

            if (specsByItem[item.id]) {
                try {
                    await connection.execute(
                        'UPDATE order_items SET design_spec_id = ?, design_spec_version = ? WHERE id = ?',
                        [specsByItem[item.id].spec_id, specsByItem[item.id].version, itemResult.insertId]
                    );
                } catch (specErr) {
                    console.error('Could not record the specification version on item ' + itemResult.insertId + ':', specErr.message);
                }
            }

            // The frozen sheet: the numbers the customer confirmed, copied so a later
            // edit to the profile cannot change what the workshop was told to cut.
            if (item.product_type === 'made_to_measure') {
                const sheet = sheetsByItem[item.id];
                await connection.execute(
                    'INSERT INTO measurement_snapshots (order_item_id, profile_id, user_email, garment_type, values_json, fit_preference, approved_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
                    [itemResult.insertId, sheet.id, user_email, sheet.garment_type, JSON.stringify(sheet.values_json), sheet.fit_preference || null]
                );
            }

            // The agreement this order stands on: the design, the specification and
            // sheet versions it was ordered against, the price, and the day. Written
            // inside the order's own transaction so an order never exists without it.
            // A passport failure must not take the order down with it.
            try {
                await orderPassport.recordAgreement(connection, {
                    orderId: internalOrderId,
                    orderItemId: itemResult.insertId,
                    item: item,
                    spec: specsByItem[item.id] || null,
                    sheet: sheetsByItem[item.id] || null,
                    materialId: specsByItem[item.id] ? specsByItem[item.id].material_id : null
                });
            } catch (passportErr) {
                console.error('Could not record the agreement for item ' + itemResult.insertId + ':', passportErr.message);
            }
            
            itemsHtml += `
                <div style="padding: 15px; border-bottom: 1px solid #1a1a1a; display: flex; align-items: center; gap: 15px;">
                    <div style="flex-grow: 1;">
                        <strong style="color: #fff; font-size: 16px;">${item.name}</strong><br>
                        <small style="color: #666; font-size: 11px; text-transform: uppercase; letter-spacing: 1px;">
                            Architect: ${architect} | 
                            ${item.selected_size ? `Size: ${item.selected_size} | ` : ''}
                            ${item.selected_color ? `Palette: ${item.selected_color}` : ''}
                        </small>
                    </div>
                    <div style="text-align: right;">
                        <span style="color: #00F0FF; font-weight: 900;">$${item.price}</span>
                        <span style="color: #444; font-size: 10px; margin-left: 5px;">x${item.quantity}</span>
                    </div>
                </div>
            `;

            // Decrease quantity and mark as sold when none are left. The remaining
            // count is computed from the row read under FOR UPDATE above: in MySQL the
            // second assignment in a SET sees the column's new value, so the old
            // expression marked a two-unit piece sold after the first sale and the last
            // unit could never be bought.
            const remaining = Math.max(0, Number(item.quantityBefore) - item.quantity);
            await connection.execute(
                'UPDATE products SET quantity = ?, isSold = ? WHERE id = ?',
                [remaining, remaining <= 0 ? 1 : 0, item.id]
            );
        }

        // The first entry in the passport: the order opening, placed by the customer.
        try {
            await orderPassport.recordStageEvent(connection, {
                orderId: internalOrderId,
                from: null,
                to: orderStatus,
                actorEmail: user_email,
                actorRole: 'customer',
                note: 'Order placed'
            });
        } catch (openingErr) {
            console.error('Could not record the opening stage for order ' + internalOrderId + ':', openingErr.message);
        }

        // 3. Log Financial Transaction. An unpaid order is not revenue, so it is
        // not written here and does not show up in the finance totals.
        if (paid || simulated) {
            await connection.execute(
                'INSERT INTO transactions (user_email, amount, payment_method, transaction_type, payment_simulated, order_id) VALUES (?, ?, ?, ?, ?, ?)',
                [user_email, total_amount, paymentMethod, 'order', simulated ? 1 : 0, internalOrderId]
            );
        }

        // A completed payment is money in hand, so it pays the deposit it was asked
        // for. Until now only an admin recording a manual payment set this flag, so an
        // order paid through the gateway sat confirmed with the deposit unpaid and the
        // piece could not go into production. How it was taken is recorded with it;
        // the admin override stays for the transfer and cash case.
        if ((paid || simulated) && deposit_amount > 0) {
            await connection.execute(
                'UPDATE orders SET deposit_paid = 1, deposit_paid_at = NOW(), deposit_method = ? WHERE id = ?',
                [simulated ? 'simulated' : 'card', internalOrderId]
            );
            await connection.execute('UPDATE order_items SET deposit_paid = 1 WHERE order_id = ?', [internalOrderId]);
        }

        // 4. Clear User Cart
        await connection.execute('DELETE FROM cart_items WHERE user_email = ?', [user_email]);

        await connection.commit();

        // 4. An unpaid order stops here. Nothing is confirmed, no "order confirmed"
        // mail goes to the customer, and no "ship it" mail goes to the designer.
        if (!paid && !simulated) {
            return { success: true, id: internalOrderId, order_id: finalOrderId, status: orderStatus, payment_pending: true };
        }

        // 5. Send Confirmation Email to User
        // The same id the row was stored with, not a second one from a second clock read.
        const generatedOrderId = finalOrderId;
        
        const userMailOptions = orderData.lang === 'ar'
            ? arabicOrderMail({ orderId: generatedOrderId, items: resolvedItems, total: total_amount, shipping: shipping, simulated: simulated })
            : {
            from: `"LUMINA PROTOCOL" <${process.env.EMAIL_USER}>`,
            to: user_email,
            subject: `${simulated ? '[TEST PAYMENT] ' : ''}Your LUMINA order ${generatedOrderId}`,
            html: `
                <div style="background: #050505; color: white; padding: 40px; font-family: 'Inter', sans-serif; text-align: center; border: 1px solid #1a1a1a;">
                    ${simulated ? '<div style="background: #FFD700; color: #000; padding: 16px; font-weight: 900; letter-spacing: 2px; font-size: 13px; margin-bottom: 24px; text-transform: uppercase;">Test payment - no money was taken</div>' : ''}
                    <div style="margin-bottom: 30px;">
                        <h1 style="color: #00F0FF; font-size: 42px; font-weight: 900; letter-spacing: -2px; margin: 0; text-transform: uppercase;">LUMINA</h1>
                        <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: #444; margin-top: 5px;">Order confirmation</p>
                    </div>
                    
                    <div style="background: #0a0a0a; border: 1px solid #1a1a1a; padding: 40px; border-radius: 30px; margin: 30px auto; text-align: left; max-width: 600px; box-shadow: 0 20px 50px rgba(0,0,0,0.5);">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; border-bottom: 1px solid #1a1a1a; padding-bottom: 20px;">
                            <div>
                                <h2 style="margin: 0; color: #fff; font-size: 24px; font-weight: 800;">Order Manifested</h2>
                                <p style="color: #666; font-size: 12px; margin-top: 5px;">ID: <span style="color: #00F0FF; font-family: monospace;">${generatedOrderId}</span></p>
                            </div>
                            <div style="background: #00F0FF22; color: #00F0FF; padding: 8px 15px; border-radius: 10px; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px;">Confirmed</div>
                        </div>

                        <p style="color: #aaa; font-size: 14px; line-height: 1.6;">We've successfully verified your neural transaction. Your fashion assets are being prepared for logistics protocol. Welcome to the architecture of the future.</p>
                        
                        <div style="margin: 30px 0; background: #000; padding: 20px; border-radius: 20px; border: 1px solid #111;">
                            <p style="color: #444; font-size: 10px; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 15px;">Acquired Assets</p>
                            ${itemsHtml}
                        </div>

                        <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 20px; border-top: 1px solid #1a1a1a;">
                            <span style="color: #666; font-size: 14px;">Order total:</span>
                            <strong style="color: #00F0FF; font-size: 28px; font-weight: 900;">EGP ${total_amount}</strong>
                        </div>
                    </div>

                    <div style="max-width: 600px; margin: 0 auto; text-align: left; padding: 0 20px;">
                        <h4 style="color: #444; text-transform: uppercase; font-size: 10px; letter-spacing: 2px; margin-bottom: 10px;">Delivery Node</h4>
                        <p style="color: #888; font-size: 12px; margin: 0; line-height: 1.5;">
                            ${shipping.name}<br>
                            ${shipping.address}<br>
                            ${shipping.phone}
                        </p>
                    </div>

                    <div style="margin-top: 50px; padding-top: 30px; border-top: 1px solid #1a1a1a;">
                        <p style="color: #333; font-size: 10px; letter-spacing: 1px;">© 2026 LUMINA PROTOCOL | NEURAL FASHION NETWORK</p>
                    </div>
                </div>
            `
        };

        // The receipt and the designer alert go out on the transport the module
        // already built and verified at boot. processOrder used to open a second
        // Gmail transport for every order, which is a second SMTP connection and a
        // second set of credentials handling the same mail, and it also skipped the
        // app-password space stripping the shared transport does.
        // The order is already committed, so a failed receipt must not fail the
        // order. It is awaited and named, so the failure is recorded with the
        // order it belongs to instead of disappearing into a detached promise.
        try {
            await transporter.sendMail(userMailOptions);
        } catch (mailErr) {
            console.error(`Order ${generatedOrderId}: receipt to ${user_email} failed:`, mailErr.message);
        }

        // 6. Notify Designers (Architects)
        for (const [dEmail, dItems] of Object.entries(designerItems)) {
            let designerItemsHtml = dItems.map(item => `
                <div style="padding: 10px; border-bottom: 1px solid #1a1a1a;">
                    <strong style="color: #FFD700;">${item.name}</strong><br>
                    <small style="color: #666;">Size: ${item.selected_size || 'N/A'} | Palette: ${item.selected_color || 'Default'}</small><br>
                    <span style="color: #fff;">$${item.price} x ${item.quantity}</span>
                </div>
            `).join('');

            const designerMailOptions = {
                from: `"LUMINA LOGISTICS" <${process.env.EMAIL_USER}>`,
                to: dEmail,
                subject: `${simulated ? '[TEST PAYMENT] ' : ''}Neural Alert: Your Asset has been Acquired`,
                html: `
                    <div style="background: #050505; color: white; padding: 40px; font-family: 'Inter', sans-serif; text-align: center;">
                        ${simulated ? '<div style="background: #FFD700; color: #000; padding: 14px; font-weight: 900; letter-spacing: 1px; font-size: 12px; margin-bottom: 20px; text-transform: uppercase;">Test payment - this order is a test. Do not ship anything and do not expect a payout.</div>' : ''}
                        <div style="margin-bottom: 30px;">
                            <h1 style="color: #FFD700; font-size: 32px; font-weight: 900; margin: 0; text-transform: uppercase;">LUMINA</h1>
                            <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: #444;">Sales Protocol Active</p>
                        </div>
                        
                        <div style="background: #0a0a0a; border: 1px solid #FFD70022; padding: 40px; border-radius: 30px; margin: 30px auto; text-align: left; max-width: 600px;">
                            <h2 style="color: #fff; font-size: 20px; font-weight: 800; margin-bottom: 10px;">Asset Manifested for Logistics</h2>
                            <p style="color: #888; font-size: 14px; line-height: 1.6;">Your neural assets have been acquired in order <strong>${generatedOrderId}</strong>. Please initiate logistics protocol immediately.</p>
                            
                            <div style="margin: 25px 0; background: #000; padding: 20px; border-radius: 20px; border: 1px solid #111;">
                                <p style="color: #444; font-size: 9px; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 15px;">Acquired Items</p>
                                ${designerItemsHtml}
                            </div>

                            <div style="margin: 25px 0; background: #FFD70011; padding: 20px; border-radius: 20px; border: 1px solid #FFD70022;">
                                <p style="color: #FFD700; font-size: 9px; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 10px;">Deployment Node (Customer)</p>
                                <p style="color: #ccc; font-size: 12px; margin: 0; line-height: 1.5;">
                                    ${shipping.name}<br>
                                    ${shipping.address}<br>
                                    ${shipping.phone}
                                </p>
                            </div>

                            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/designer-portal.html" style="display: block; text-align: center; background: #FFD700; color: #000; padding: 15px; border-radius: 15px; text-decoration: none; font-weight: 900; font-size: 12px; text-transform: uppercase; letter-spacing: 1px;">Access Designer Vault</a>
                        </div>
                    </div>
                `
            };
            try {
                await transporter.sendMail(designerMailOptions);
            } catch (mailErr) {
                console.error(`Order ${generatedOrderId}: designer alert to ${dEmail} failed:`, mailErr.message);
            }
        }

        return { success: true, id: internalOrderId, order_id: finalOrderId, status: orderStatus, simulated };
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Process Order Error:', err);
        throw err;
    } finally {
        if (connection) connection.release();
    }
}

// Create Order Checkout Session
router.post('/stripe/create-order-session', requireAuth, async (req, res) => {
    // No provider is configured yet, so this route can only fail. A card order
    // session is never opened until one is.
    if (!stripe) {
        return res.status(503).json({ error: 'Card payments are not available yet.', code: 'checkout_unavailable' });
    }
    const user_email = req.user.email;
    const { items, shipping } = req.body;
    
    if (!items || items.length === 0) {
        return res.status(400).json({ error: 'Missing order details', code: 'checkout_missing_details' });
    }

    try {
        // Prices come from the products table, not from the request body.
        const line_items = [];
        const pricedItems = [];
        for (const item of items) {
            const productId = parseInt(item.id, 10);
            if (!Number.isInteger(productId)) {
                return res.status(400).json({ error: 'Invalid item in order', code: 'checkout_item_invalid' });
            }
            const [rows] = await pool.execute(
                'SELECT id, name, price, architect FROM products WHERE id = ? AND status = \'approved\'',
                [productId]
            );
            if (rows.length === 0) {
                return res.status(400).json({ error: `Product ${productId} is not available`, code: 'checkout_product_unavailable', params: { product: productId } });
            }
            const product = rows[0];
            const quantity = Math.min(Math.max(parseInt(item.quantity, 10) || 1, 1), 99);
            line_items.push({
                price_data: {
                    currency: 'usd',
                    product_data: {
                        name: product.name,
                        description: `Architect: ${product.architect || 'LUMINA'}`,
                    },
                    unit_amount: Math.round(Number(product.price) * 100), // Stripe expects cents
                },
                quantity: quantity,
            });
            pricedItems.push({ ...item, id: product.id, name: product.name, price: Number(product.price), quantity: quantity });
        }

        // Add Logistics & Processing if needed
        const itemsSum = pricedItems.reduce((sum, i) => sum + (i.price * i.quantity), 0);
        const difference = (itemsSum * TAX_RATE) + SHIPPING_FLAT;
        
        if (difference > 0) {
            line_items.push({
                price_data: {
                    currency: 'usd',
                    product_data: {
                        name: 'Logistics & Neural Processing',
                        description: 'Tax and shipping fees',
                    },
                    unit_amount: Math.round(difference * 100),
                },
                quantity: 1,
            });
        }

        const session = await stripe.checkout.sessions.create({
            customer_email: user_email,
            payment_method_types: ['card'],
            line_items: line_items,
            mode: 'payment',
            success_url: `${req.protocol}://${req.get('host')}/customer-dashboard.html?status=success&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${req.protocol}://${req.get('host')}/index.html?status=cancel`,
            metadata: {
                type: 'order_payment',
                user_email: user_email,
                shipping: JSON.stringify(shipping),
                items: JSON.stringify(pricedItems.map(i => ({ id: i.id, name: i.name, price: i.price, quantity: i.quantity, selected_size: i.selected_size })))
            }
        });

        res.json({ id: session.id, url: session.url });
    } catch (err) {
        console.error('Stripe Order Session Error:', err);
        fail(res, req, err);
    }
});

// What the cart has to show. Public, because the cart needs it before anyone pays.
router.get('/order-config', (req, res) => {
    res.json({ shipping: SHIPPING_FLAT, taxRate: TAX_RATE, mtmDepositRate: MTM_DEPOSIT_RATE, simulatedPayment: SIMULATED_PAYMENT });
});

// --- ORDER ROUTES ---
// Every route below under /orders, /cart and /favorites needs a session. The
// :email in each path is kept so the existing frontend URLs keep working, but
// the handlers read the owner from the session (see ownerEmail).
router.use('/orders', requireAuth);
router.use('/cart', requireAuth);
router.use('/favorites', requireAuth);

router.post('/orders', async (req, res) => {
    try {
        // The session owns the order and only items and shipping are read from the
        // body. No total, no payment method and no user_email are taken from the
        // caller: processOrder prices every line from the products table itself.
        const result = await processOrder({
            user_email: req.user.email,
            shipping: req.body.shipping,
            items: req.body.items,
            // Optional, and the only free text a customer can attach to an order.
            customer_note: req.body.customer_note,
            // The receipt is written in the language the customer is reading.
            lang: requestLanguage(req)
        });
        res.status(201).json(result);
    } catch (err) {
        fail(res, req, err);
    }
});

// Test payment. Only while SIMULATED_PAYMENT is on: it runs the same pipeline a
// paid order runs, so the whole customer flow can be walked end to end, and the
// stored order is marked as simulated in the row, the transaction, both mails and
// both portals. With the switch off it refuses instead of quietly succeeding.
router.post('/orders/simulate-payment', async (req, res) => {
    if (!SIMULATED_PAYMENT) {
        return res.status(503).json({ error: 'Simulated payment is not enabled on this deployment', code: 'checkout_simulated_off' });
    }
    try {
        const result = await processOrder({
            user_email: req.user.email,
            shipping: req.body.shipping,
            items: req.body.items,
            // Every order this site takes comes through here while simulated payment
            // is on, so the note has to travel on this path too.
            customer_note: req.body.customer_note,
            lang: requestLanguage(req)
        }, null, { paid: true, simulated: true });
        res.status(201).json(result);
    } catch (err) {
        fail(res, req, err);
    }
});

// A designer's own orders: the orders that contain their pieces, with their own
// items only. The designer comes from the session, so one designer cannot ask for
// another's sales by putting a different address in the path.
router.get('/orders/designer', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [orders] = await connection.execute(
            `SELECT DISTINCT o.* FROM orders o
             JOIN order_items i ON i.order_id = o.id
             WHERE i.designerEmail = ?
             ORDER BY o.created_at DESC`,
            [req.user.email]
        );

        const fullOrders = [];
        for (const order of orders) {
            const [items] = await connection.execute(
                'SELECT * FROM order_items WHERE order_id = ? AND designerEmail = ?',
                [order.id, req.user.email]
            );
            // A designer reads the piece, not the customer's address: some early
            // rows were written with the address inside the name.
            for (const item of items) item.product_name = pieceName(item.product_name);
            fullOrders.push({
                ...order,
                items,
                date: order.created_at,
                totals: { total: parseFloat(order.total_amount) }
            });
        }

        // A test payment is still a real piece to make; the designer just needs to
        // know not to ship it.
        for (const order of fullOrders) {
            order.payment_simulated = isSimulatedOrder(order) ? 1 : 0;
        }

        res.json(fullOrders);
    } catch (err) {
        console.error('Designer Orders Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// A designer moves one of their own pieces to the next production stage. Ownership
// comes from the session and the item's own designerEmail, so a designer can never
// touch another designer's item, and the only accepted move is the next stage
// forward. The admin keeps its own override on the order.
// The managed-service stages, in order. The order status the admin owns sits above
// these: a piece can be in production while the order is still 'processing'.
const PRODUCTION_STAGES = ['in_production', 'quality_check', 'delivery'];

router.put('/designer/order-items/:id/stage', requireAuth, async (req, res) => {
    let connection;
    try {
        const itemId = parseInt(req.params.id, 10);
        const stage = String(req.body.stage || '');
        if (!Number.isInteger(itemId)) {
            return res.status(400).json({ error: 'An order item id is required' });
        }
        if (!PRODUCTION_STAGES.includes(stage)) {
            return res.status(400).json({ error: 'Unknown production stage' });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT i.id, i.designerEmail, i.production_stage, o.status AS order_status
             FROM order_items i
             JOIN orders o ON o.id = i.order_id
             WHERE i.id = ? FOR UPDATE`,
            [itemId]
        );
        if (rows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ error: 'Order item not found' });
        }
        const item = rows[0];
        if (String(item.designerEmail || '').toLowerCase() !== String(req.user.email || '').toLowerCase()) {
            await connection.rollback();
            return res.status(403).json({ error: 'This piece belongs to another designer' });
        }
        if (item.order_status === 'cancelled') {
            await connection.rollback();
            return res.status(409).json({ error: 'This order was cancelled' });
        }
        const currentIndex = PRODUCTION_STAGES.indexOf(item.production_stage);
        const nextIndex = PRODUCTION_STAGES.indexOf(stage);
        if (nextIndex !== currentIndex + 1) {
            await connection.rollback();
            return res.status(409).json({ error: 'A piece moves one stage at a time, forward only' });
        }
        if (stage === 'in_production') {
            const blocked = await cutBlockedReason(connection, itemId);
            if (blocked) {
                await connection.rollback();
                return res.status(409).json({ error: blocked });
            }
        }

        await connection.execute(
            'UPDATE order_items SET production_stage = ?, stage_updated_at = NOW() WHERE id = ?',
            [stage, itemId]
        );
        await connection.commit();
        res.json({ success: true, stage: stage });
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Production Stage Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/orders/:email', async (req, res) => {
    let connection;
    try {
        const { email } = req.params;
        connection = await pool.getConnection();

        // Only your own orders, unless you are an administrator.
        const owner = ownerEmail(req);

        // Get orders
        const [orders] = await connection.execute('SELECT * FROM orders WHERE user_email = ? ORDER BY created_at DESC', [owner]);

        // For each order, get its items
        const fullOrders = [];
        for (const order of orders) {
            const [items] = await connection.execute('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
            fullOrders.push({
                // Same classification as the admin figures, so a customer sees the
                // same "test payment" label the console shows for their order.
                payment_simulated: isSimulatedOrder(order) ? 1 : 0,
                ...order,
                items: items.map(item => ({
                    ...item,
                    selected_size: item.selected_size // Ensure size is included
                })),
                date: order.created_at, // Use created_at as date
                status: order.status, // Ensure status is passed
                totals: { total: parseFloat(order.total_amount) } // Format for frontend
            });
        }

        res.json(fullOrders);
    } catch (err) {
        console.error('Get Orders Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- SUBSCRIPTION & UPGRADE ROUTES ---
router.post('/auth/upgrade', requireAdmin, async (req, res) => {
    let connection;
    try {
        const { userId, email, plan, amount, paymentMethod } = req.body;
        connection = await pool.getConnection();
        await connection.beginTransaction();

        console.log(`--- Processing Premium Upgrade for ${email} ---`);

        // 1. Update User Tier
        const [updateResult] = await connection.execute(
            'UPDATE users SET subscription_tier = ? WHERE id = ?',
            [plan, userId]
        );

        if (updateResult.affectedRows === 0) {
            throw new Error('User not found for upgrade');
        }

        // 2. Log Financial Transaction
        await connection.execute(
            'INSERT INTO transactions (user_email, amount, payment_method, transaction_type) VALUES (?, ?, ?, ?)',
            [email, amount, paymentMethod || 'Neural Credit', 'subscription']
        );

        await connection.commit();

        // 3. Get updated user profile
        const [rows] = await connection.execute('SELECT * FROM users WHERE id = ?', [userId]);
        const user = rows[0];
        delete user.password;

        // 4. Send Confirmation Email
        const mailOptions = {
            from: `"LUMINA PROTOCOL" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: `Welcome to the Elite: Premium Protocol Activated`,
            html: `
                <div style="background: #000; color: white; padding: 40px; font-family: sans-serif; text-align: center;">
                    <h1 style="color: #FFD700; font-size: 32px; font-weight: 900; letter-spacing: -1px;">LUMINA ELITE</h1>
                    <p style="text-transform: uppercase; letter-spacing: 3px; font-size: 10px; color: #666;">Subscription Manifest</p>
                    <div style="background: #111; border: 1px solid #FFD70033; padding: 30px; border-radius: 20px; margin: 30px 0; text-align: left;">
                        <h2 style="margin-top: 0; color: #FFD700;">Premium Activated</h2>
                        <p style="color: #888;">Welcome to the next level of fashion architecture. Your account has been upgraded to <strong>${plan.toUpperCase()}</strong>.</p>
                        <hr style="border: 0; border-top: 1px solid #222; margin: 20px 0;">
                        <ul style="color: #fff; list-style: none; padding: 0;">
                            <li style="margin-bottom: 10px;">✅ Unlimited Asset Synthesis</li>
                            <li style="margin-bottom: 10px;">✅ Verified Architect Badge</li>
                            <li style="margin-bottom: 10px;">✅ Priority Neural Processing</li>
                            <li style="margin-bottom: 10px;">✅ Advanced Analytics Access</li>
                        </ul>
                    </div>
                    <p style="color: #666; font-size: 11px;">Manifest ID: SUB-${Date.now()}</p>
                    <p style="margin-top: 30px; color: #444; font-size: 10px;">© 2026 LUMINA FUTURE OF FASHION ARCHITECTURE</p>
                </div>
            `
        };

        try {
            await transporter.sendMail(mailOptions);
        } catch (mailErr) {
            console.error(`Upgrade notice to ${email || user.email} failed:`, mailErr.message);
        }

        res.json({ success: true, user, message: 'Premium Protocol Activated' });
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Upgrade Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- CART ROUTES ---
router.get('/cart/:email', async (req, res) => {
    let connection;
    try {
        const email = ownerEmail(req);
        connection = await pool.getConnection();
        // product_type travels with the row so the cart can tell a made-to-measure
        // line from a stock one without a second request.
        const [items] = await connection.execute(
            'SELECT c.*, p.product_type FROM cart_items c LEFT JOIN products p ON p.id = c.product_id WHERE c.user_email = ?',
            [email]
        );
        res.json(items);
    } catch (err) {
        console.error('Get Cart Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.post('/cart', async (req, res) => {
    let connection;
    try {
        const user_email = req.user.email;
        const { product_id, name, price, img, architect, quantity, selected_size, selected_color, measurement_profile_id } = req.body;
        connection = await pool.getConnection();

        // A made-to-measure piece needs a submitted sheet before it can even sit in
        // the cart. The order path checks again; this stops the row that the order
        // path would otherwise be trusting.
        const [cartProduct] = await connection.execute('SELECT id, product_type FROM products WHERE id = ?', [product_id]);
        if (cartProduct.length === 0) {
            return res.status(404).json({ error: 'Product not found', code: 'cart_product_not_found' });
        }
        let sheetId = null;
        if (cartProduct[0].product_type === 'made_to_measure') {
            const ready = await measurementReady(connection, user_email, measurement_profile_id, 'tshirt');
            if (!ready.ok) return res.status(400).json({ error: ready.error, code: ready.code });
            sheetId = ready.sheet.id;
        }

        // Check if item already in cart with same size and color. <=> compares
        // NULLs as equal: with = , a piece with no size or colour never matched its
        // own row, so every add inserted another copy of it.
        const [existing] = await connection.execute(
            'SELECT id, quantity FROM cart_items WHERE user_email = ? AND product_id = ? AND selected_size <=> ? AND selected_color <=> ?',
            [user_email, product_id, selected_size || null, selected_color || null]
        );

        if (existing.length > 0) {
            // Update quantity
            await connection.execute(
                'UPDATE cart_items SET quantity = quantity + ?, measurement_profile_id = COALESCE(?, measurement_profile_id) WHERE id = ?',
                [quantity || 1, sheetId, existing[0].id]
            );
        } else {
            // Insert new item
            await connection.execute(
                'INSERT INTO cart_items (user_email, product_id, name, price, img, architect, quantity, selected_size, selected_color, measurement_profile_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [user_email, product_id, name, price, img || null, architect || null, quantity || 1, selected_size || null, selected_color || null, sheetId]
            );
        }

        const [updatedCart] = await connection.execute('SELECT * FROM cart_items WHERE user_email = ?', [user_email]);
        res.json(updatedCart);
    } catch (err) {
        console.error('Add to Cart Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.delete('/cart/:email/:productId', async (req, res) => {
    let connection;
    try {
        const { productId } = req.params;
        const email = ownerEmail(req);
        // size and color narrow the delete to one line of the cart. Without them
        // every copy of the product goes, which is what the old callers expected.
        const { size, color, sheet } = req.query;
        connection = await pool.getConnection();
        if (sheet !== undefined) {
            // A made-to-measure line carries no size and no colour: the sheet it is cut
            // from is what tells one line from another.
            await connection.execute(
                'DELETE FROM cart_items WHERE user_email = ? AND product_id = ? AND measurement_profile_id = ?',
                [email, productId, sheet === '' ? null : sheet]
            );
        } else if (size !== undefined || color !== undefined) {
            await connection.execute(
                'DELETE FROM cart_items WHERE user_email = ? AND product_id = ? AND selected_size <=> ? AND selected_color <=> ?',
                [email, productId, size === undefined ? null : size, color === undefined ? null : color]
            );
        } else {
            await connection.execute('DELETE FROM cart_items WHERE user_email = ? AND product_id = ?', [email, productId]);
        }
        const [updatedCart] = await connection.execute('SELECT * FROM cart_items WHERE user_email = ?', [email]);
        res.json(updatedCart);
    } catch (err) {
        console.error('Delete Cart Item Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.delete('/cart/:email', async (req, res) => {
    let connection;
    try {
        const email = ownerEmail(req);
        connection = await pool.getConnection();
        await connection.execute('DELETE FROM cart_items WHERE user_email = ?', [email]);
        res.json({ message: 'Cart cleared' });
    } catch (err) {
        console.error('Clear Cart Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- FAVORITES ROUTES ---
router.get('/favorites/:email', async (req, res) => {
    let connection;
    try {
        const email = ownerEmail(req);
        connection = await pool.getConnection();
        const [favs] = await connection.execute('SELECT product_id FROM favorites WHERE user_email = ?', [email]);
        res.json(favs.map(f => String(f.product_id)));
    } catch (err) {
        console.error('Get Favorites Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.post('/favorites/toggle', async (req, res) => {
    let connection;
    try {
        const user_email = req.user.email;
        const { product_id } = req.body;
        connection = await pool.getConnection();

        const [existing] = await connection.execute(
            'SELECT id FROM favorites WHERE user_email = ? AND product_id = ?',
            [user_email, product_id]
        );

        if (existing.length > 0) {
            await connection.execute('DELETE FROM favorites WHERE id = ?', [existing[0].id]);
        } else {
            await connection.execute('INSERT INTO favorites (user_email, product_id) VALUES (?, ?)', [user_email, product_id]);
        }

        const [updatedFavs] = await connection.execute('SELECT product_id FROM favorites WHERE user_email = ?', [user_email]);
        res.json(updatedFavs.map(f => String(f.product_id)));
    } catch (err) {
        console.error('Toggle Favorite Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Opens a conversation with a designer without publishing their number. The
// number is read here and used to build the link; it is never returned to the
// page, and the public designer list does not carry it.
// The contact channel for a designer's work. Their number is personal, so it is
// not handed to any account that asks for it: it opens only for a customer who
// has an order containing that designer's pieces, which is when the number is
// the customer's business (sizing, a change, a delivery question). Everyone else
// is told why, and no number leaves the server for them.
router.post('/designers/:id/contact', requireAuth, async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            'SELECT id, username, email, phone FROM users WHERE id = ? AND role = \'designer\'',
            [id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Designer not found' });
        }

        const designer = rows[0];

        // Has this customer actually bought something from this designer? The
        // designer's address is copied onto each order item when the order is
        // placed, so the check is against the orders that really exist.
        const [purchases] = await connection.execute(
            `SELECT o.id FROM orders o
             JOIN order_items i ON i.order_id = o.id
             WHERE o.user_email = ? AND i.designerEmail = ?
             LIMIT 1`,
            [req.user.email, designer.email]
        );
        if (purchases.length === 0) {
            return res.status(403).json({
                error: 'Direct contact with this designer opens once you have an order for their work.',
                code: 'contact_requires_order'
            });
        }
        let cleanPhone = String(designer.phone || '').replace(/\D/g, '');
        if (!cleanPhone) {
            return res.status(409).json({ error: 'This designer has no contact number on file yet.', code: 'contact_no_number' });
        }
        // A local Egyptian number in the 01xxxxxxxxx form needs the 20 prefix.
        if (cleanPhone.length === 11 && cleanPhone.startsWith('01')) {
            cleanPhone = '2' + cleanPhone;
        }

        res.json({
            designer_id: designer.id,
            username: designer.username,
            whatsapp_url: `https://api.whatsapp.com/send?phone=${cleanPhone}`
        });
    } catch (err) {
        console.error('Designer Contact Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/feedbacks/:productId', async (req, res) => {
    let connection;
    try {
        const { productId } = req.params;
        connection = await pool.getConnection();
        // The reviewer's email address is not part of a public review list.
        const [rows] = await connection.execute(
            'SELECT id, product_id, user_name, rating, comment, created_at FROM feedbacks WHERE product_id = ? ORDER BY created_at DESC',
            [productId]
        );
        res.json(rows);
    } catch (err) {
        console.error('Get Feedbacks Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.post('/feedbacks', requireAuth, async (req, res) => {
    let connection;
    try {
        const user_email = req.user.email;
        const user_name = req.user.username;
        const { product_id, rating, comment } = req.body;
        
        if (!product_id || !rating || !comment) {
            return res.status(400).json({ error: 'Missing required feedback parameters', code: 'feedback_missing' });
        }

        connection = await pool.getConnection();
        
        // Anti-Failure Protocol: Ensure table and columns are perfect
        try {
            await connection.execute(`
                CREATE TABLE IF NOT EXISTS feedbacks (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    user_email VARCHAR(255),
                    user_name VARCHAR(255) DEFAULT 'Anonymous',
                    product_id INT,
                    rating INT,
                    comment TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
                )
            `);
            
            // Check for user_name column specifically
            const [columns] = await connection.execute('SHOW COLUMNS FROM feedbacks');
            if (!columns.map(c => c.Field).includes('user_name')) {
                await connection.execute('ALTER TABLE feedbacks ADD COLUMN user_name VARCHAR(255) DEFAULT "Anonymous" AFTER user_email');
            }
        } catch (migrationErr) {
            console.error('Feedback Auto-Migration Warning:', migrationErr.message);
        }

        // A review has to come from someone who bought the piece. Until now anyone
        // signed in could post a rating on any listing, including their own.
        const [purchases] = await connection.execute(
            `SELECT 1 FROM order_items i
             JOIN orders o ON o.id = i.order_id
             WHERE o.user_email = ? AND i.product_id = ?
               AND o.status IN ('confirmed', 'shipped', 'delivered')
             LIMIT 1`,
            [user_email, product_id]
        );
        if (purchases.length === 0) {
            return res.status(403).json({ error: 'Only a customer who has bought this piece can review it.', code: 'feedback_purchase_only' });
        }

        await connection.execute(
            'INSERT INTO feedbacks (product_id, user_email, user_name, rating, comment) VALUES (?, ?, ?, ?, ?)',
            [product_id, user_email, user_name || 'Anonymous', rating, comment]
        );
        
        res.status(201).json({ success: true, message: 'Feedback manifested successfully', code: 'feedback_recorded' });
    } catch (err) {
        console.error('Submit Feedback Critical Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// --- DESIGNER ROUTES ---
// --- CHAT ---
// A conversation belongs to one customer and one designer. The admin is inside every
// one of them as an observer who can speak, and has a separate direct thread with each
// designer. Authorisation is decided here, per request, from the session user; the UI
// never decides who may read a thread.

function chatRoleFor(user) {
    if (!user) return null;
    if (user.role === 'admin') return 'admin';
    if (user.role === 'designer') return 'designer';
    return 'customer';
}

// May this session user open this conversation at all?
function canAccessConversation(user, conversation) {
    const role = chatRoleFor(user);
    if (!role) return false;
    if (role === 'admin') return true;
    const email = String(user.email || '').toLowerCase();
    if (role === 'designer') return String(conversation.designer_email || '').toLowerCase() === email;
    return conversation.kind === 'customer_designer' && String(conversation.customer_email || '').toLowerCase() === email;
}

async function loadConversation(connection, id) {
    const [rows] = await connection.execute('SELECT * FROM conversations WHERE id = ?', [id]);
    return rows[0] || null;
}

async function conversationSummary(connection, conversation, viewerEmail) {
    const [[{ unread }]] = await connection.execute(
        'SELECT COUNT(*) as unread FROM chat_messages WHERE conversation_id = ? AND read_at IS NULL AND sender_email <> ?',
        [conversation.id, viewerEmail]
    );
    const [last] = await connection.execute(
        'SELECT body, sender_email, created_at FROM chat_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1',
        [conversation.id]
    );
    const [people] = await connection.execute(
        'SELECT email, username, photo FROM users WHERE email IN (?, ?)',
        [conversation.customer_email || '', conversation.designer_email]
    );
    const nameFor = function (email) {
        const found = people.filter(function (u) { return String(u.email).toLowerCase() === String(email || '').toLowerCase(); })[0];
        return found ? (found.username || found.email) : (email || '');
    };
    return {
        id: conversation.id,
        kind: conversation.kind,
        customer_email: conversation.customer_email,
        designer_email: conversation.designer_email,
        customer_name: nameFor(conversation.customer_email),
        designer_name: nameFor(conversation.designer_email),
        last_message: last[0] ? last[0].body : null,
        last_message_at: last[0] ? last[0].created_at : conversation.created_at,
        last_sender: last[0] ? last[0].sender_email : null,
        unread: unread
    };
}

// Who belongs to this conversation: the two people named on it, plus the
// administrators, who are party to every thread so they can answer either side.
async function chatParticipants(connection, conversation) {
    const [admins] = await connection.execute("SELECT email FROM users WHERE role = 'admin'");
    const people = [];
    const push = function (email) {
        const value = String(email || '').trim();
        if (value && !people.some(function (p) { return p.toLowerCase() === value.toLowerCase(); })) people.push(value);
    };
    push(conversation.customer_email);
    push(conversation.designer_email);
    admins.forEach(function (a) { push(a.email); });
    return people;
}

// "Not active" means nobody has had the site open on that account for five minutes.
// The badge, the toast and the browser notification cover someone who is looking.
const CHAT_ACTIVE_WINDOW_MINUTES = 5;

async function touchChatActivity(connection, email) {
    try {
        await connection.execute('UPDATE users SET last_active_at = NOW() WHERE email = ?', [email]);
    } catch (err) {
        // A missing column must never stop a message from being delivered.
    }
}

// The mail says what was said and who said it, and nothing else about the thread.
function chatAlertMail(senderName, body) {
    const text = String(body || '');
    const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return {
        subject: 'New message from ' + senderName + ' on LUMINA',
        text: senderName + ' sent you a message on LUMINA:\n\n' + text + '\n\nOpen LUMINA to reply.',
        html: '<p><strong>' + senderName + '</strong> sent you a message on LUMINA:</p>' +
            '<blockquote style="margin:12px 0;padding:8px 12px;border-left:3px solid #C9B79C">' + safe.replace(/\n/g, '<br>') + '</blockquote>' +
            '<p>Open LUMINA to reply.</p>'
    };
}

// Everyone in the conversation except the sender hears about it; nobody outside it does.
async function notifyChatRecipients(connection, conversation, message, sender) {
    const participants = await chatParticipants(connection, conversation);
    const senderEmail = String(sender.email || '').toLowerCase();
    const recipients = participants.filter(function (email) { return email.toLowerCase() !== senderEmail; });
    const senderName = sender.role === 'admin' ? 'LUMINA' : (sender.username || sender.email);
    const mail = chatAlertMail(senderName, message.body);
    for (const email of recipients) {
        try {
            await connection.execute(
                'INSERT INTO chat_message_alerts (conversation_id, message_id, recipient_email) VALUES (?, ?, ?)',
                [conversation.id, message.id, email]
            );
        } catch (err) {
            console.error('Chat alert insert failed:', err.message);
        }
        try {
            const [rows] = await connection.execute('SELECT last_active_at FROM users WHERE email = ?', [email]);
            const last = rows[0] && rows[0].last_active_at ? new Date(rows[0].last_active_at).getTime() : 0;
            const idleMinutes = last ? (Date.now() - last) / 60000 : Infinity;
            if (idleMinutes < CHAT_ACTIVE_WINDOW_MINUTES) continue;
            await transporter.sendMail({
                from: '"LUMINA" <' + process.env.EMAIL_USER + '>',
                to: email,
                subject: mail.subject,
                text: mail.text,
                html: mail.html
            });
        } catch (err) {
            console.error('Chat alert mail failed:', err.message);
        }
    }
    return recipients;
}

router.get('/chat/conversations', requireAuth, async (req, res) => {
    let connection;
    try {
        const role = chatRoleFor(req.user);
        const email = String(req.user.email || '').toLowerCase();
        connection = await pool.getConnection();
        let query = 'SELECT * FROM conversations ORDER BY last_message_at DESC';
        let params = [];
        if (role === 'designer') {
            query = 'SELECT * FROM conversations WHERE LOWER(designer_email) = ? ORDER BY last_message_at DESC';
            params = [email];
        } else if (role === 'customer') {
            query = "SELECT * FROM conversations WHERE kind = 'customer_designer' AND LOWER(customer_email) = ? ORDER BY last_message_at DESC";
            params = [email];
        }
        const [rows] = await connection.execute(query, params);
        const out = [];
        for (const row of rows) out.push(await conversationSummary(connection, row, req.user.email));
        res.json(out);
    } catch (err) {
        console.error('Chat list error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/chat/unread', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const role = chatRoleFor(req.user);
        const email = String(req.user.email || '').toLowerCase();
        let where = '1 = 1';
        let params = [req.user.email];
        if (role === 'designer') { where = 'LOWER(c.designer_email) = ?'; params = [req.user.email, email]; }
        else if (role === 'customer') { where = "c.kind = 'customer_designer' AND LOWER(c.customer_email) = ?"; params = [req.user.email, email]; }
        const [[{ unread }]] = await connection.execute(
            `SELECT COUNT(*) as unread FROM chat_messages m JOIN conversations c ON c.id = m.conversation_id
             WHERE ${where} AND m.read_at IS NULL AND m.sender_email <> ?`,
            params
        );
        // The newest unread message, so the page can say who wrote and show it in a toast.
        const [latest] = await connection.execute(
            `SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_email, u.username as sender_name
             FROM chat_messages m JOIN conversations c ON c.id = m.conversation_id
             LEFT JOIN users u ON u.email = m.sender_email
             WHERE ${where} AND m.read_at IS NULL AND m.sender_email <> ?
             ORDER BY m.id DESC LIMIT 1`,
            params
        );
        // Polling this endpoint is how the page says it is open, so it counts as activity.
        await touchChatActivity(connection, req.user.email);
        res.json({ unread: unread, latest: latest[0] || null });
    } catch (err) {
        console.error('Chat unread error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Opens the conversation with a designer, creating it the first time. A customer
// gets the thread with that designer; an admin asking with kind=admin_designer gets
// the direct thread with that designer.
router.post('/chat/conversations', requireAuth, async (req, res) => {
    let connection;
    try {
        const role = chatRoleFor(req.user);
        const designerId = parseInt(req.body.designerId, 10);
        const wantsAdminThread = String(req.body.kind || '') === 'admin_designer';
        if (!Number.isInteger(designerId)) {
            return res.status(400).json({ error: 'A designer is required', code: 'chat_designer_required' });
        }
        if (wantsAdminThread && role !== 'admin') {
            return res.status(403).json({ error: 'Administrator access required', code: 'chat_admin_only' });
        }
        if (!wantsAdminThread && role === 'designer') {
            return res.status(403).json({ error: 'A designer cannot open a customer conversation', code: 'chat_designer_cannot_open' });
        }
        connection = await pool.getConnection();
        const [designers] = await connection.execute("SELECT id, email FROM users WHERE id = ? AND role = 'designer'", [designerId]);
        if (designers.length === 0) return res.status(404).json({ error: 'Designer not found', code: 'chat_designer_not_found' });
        const designerEmail = designers[0].email;

        const kind = wantsAdminThread ? 'admin_designer' : 'customer_designer';
        const customerEmail = wantsAdminThread ? '' : req.user.email;
        if (role === 'admin' && !wantsAdminThread) {
            return res.status(400).json({ error: 'An administrator opens a direct thread with the designer', code: 'chat_admin_thread' });
        }

        const [existing] = await connection.execute(
            'SELECT * FROM conversations WHERE kind = ? AND customer_email = ? AND designer_email = ?',
            [kind, customerEmail, designerEmail]
        );
        let conversation = existing[0];
        if (!conversation) {
            const [result] = await connection.execute(
                'INSERT INTO conversations (kind, customer_email, designer_email) VALUES (?, ?, ?)',
                [kind, customerEmail, designerEmail]
            );
            conversation = await loadConversation(connection, result.insertId);
        }
        res.status(201).json(await conversationSummary(connection, conversation, req.user.email));
    } catch (err) {
        console.error('Chat open error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

// Removing a thread is the admin's call: a test conversation, or one that should not
// stay. The messages go with it through the foreign key.
router.delete('/admin/chat/conversations/:id', async (req, res) => {
    let connection;
    try {
        const id = parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) return res.status(400).json({ error: 'A conversation id is required' });
        connection = await pool.getConnection();
        const [result] = await connection.execute('DELETE FROM conversations WHERE id = ?', [id]);
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Conversation not found' });
        res.json({ success: true });
    } catch (err) {
        console.error('Chat delete error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/chat/conversations/:id/messages', requireAuth, async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const conversation = await loadConversation(connection, req.params.id);
        if (!conversation) return res.status(404).json({ error: 'Conversation not found', code: 'chat_conversation_not_found' });
        if (!canAccessConversation(req.user, conversation)) {
            return res.status(403).json({ error: 'This conversation is not yours', code: 'chat_not_yours' });
        }
        await touchChatActivity(connection, req.user.email);
        const [messages] = await connection.execute(
            `SELECT m.id, m.sender_email, m.sender_role, m.body, m.created_at, m.read_at, u.username as sender_name
             FROM chat_messages m LEFT JOIN users u ON u.email = m.sender_email
             WHERE m.conversation_id = ? ORDER BY m.id ASC`,
            [conversation.id]
        );
        // Reading the thread marks the other side's messages as read for this reader.
        await connection.execute(
            'UPDATE chat_messages SET read_at = NOW() WHERE conversation_id = ? AND read_at IS NULL AND sender_email <> ?',
            [conversation.id, req.user.email]
        );
        res.json({ conversation: await conversationSummary(connection, conversation, req.user.email), messages: messages });
    } catch (err) {
        console.error('Chat messages error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.post('/chat/conversations/:id/messages', requireAuth, async (req, res) => {
    let connection;
    try {
        const body = String(req.body.body || '').replace(/\s+$/, '').slice(0, 4000);
        if (!body.trim()) return res.status(400).json({ error: 'A message cannot be empty', code: 'chat_message_empty' });
        connection = await pool.getConnection();
        const conversation = await loadConversation(connection, req.params.id);
        if (!conversation) return res.status(404).json({ error: 'Conversation not found', code: 'chat_conversation_not_found' });
        if (!canAccessConversation(req.user, conversation)) {
            return res.status(403).json({ error: 'This conversation is not yours', code: 'chat_not_yours' });
        }
        const [result] = await connection.execute(
            'INSERT INTO chat_messages (conversation_id, sender_email, sender_role, body) VALUES (?, ?, ?, ?)',
            [conversation.id, req.user.email, chatRoleFor(req.user), body]
        );
        await connection.execute('UPDATE conversations SET last_message_at = NOW() WHERE id = ?', [conversation.id]);
        const [rows] = await connection.execute('SELECT * FROM chat_messages WHERE id = ?', [result.insertId]);
        await touchChatActivity(connection, req.user.email);
        // The other people in this conversation hear about it; nobody else does.
        const notified = await notifyChatRecipients(connection, conversation, rows[0], req.user);
        res.status(201).json(Object.assign({}, rows[0], { notified: notified.length }));
    } catch (err) {
        console.error('Chat send error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/designers', async (req, res) => {
    let connection;
    try {
        connection = await pool.getConnection();
        // Every designer, not only the four with the most listings: the contact
        // modal used to stop at LIMIT 4, so a designer outside that four could
        // never be reached from the studio at all. No phone number is returned
        // here; the contact route below uses it server-side.
        const [designers] = await connection.execute(`
            SELECT u.id, u.username, u.bio, u.photo, u.email AS designer_email,
            (SELECT COUNT(*) FROM products p WHERE p.designerEmail = u.email AND p.status = 'approved') as asset_count
            FROM users u 
            WHERE u.role = 'designer' 
            ORDER BY asset_count DESC
        `);
        // An account made to run a check is not a designer a customer can buy from.
        // The address is read to make that decision and never leaves the server.
        const real = designers.filter((row) => !isTestEmail(row.designer_email));
        real.forEach((row) => { delete row.designer_email; });
        res.json(real);
    } catch (err) {
        console.error('Get Designers Error:', err);
        fail(res, req, err);
    } finally {
        if (connection) connection.release();
    }
});

module.exports = router;
