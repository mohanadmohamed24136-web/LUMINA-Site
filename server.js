const express = require('express');
const path = require('path');
const cors = require('cors');
require('dotenv').config(); // Automatically looks for .env in root

const apiRoutes = require('./backend/routes/api');
const { attachSession, isSecretConfigured } = require('./backend/middleware/auth');

// A missing or short SESSION_SECRET used to throw here. On a serverless host the
// whole API is one function, so that throw took down every route, including the
// ones that never touch a session, and the rewrites served the static index.html
// for /api instead of JSON. It is reported loudly and the session routes fail
// closed instead: no cookie can be verified, and sign-in answers 503.
if (!isSecretConfigured()) {
    console.error('SESSION_SECRET is missing or shorter than 32 characters. Sign-in and sessions are disabled until it is set; the rest of the site keeps serving.');
}

const app = express();
const PORT = process.env.PORT || 3000;
app.disable('x-powered-by');

// Middleware
// Same-origin by default: the pages and the API are served from one host. Set
// ALLOWED_ORIGINS to a comma-separated list only if a separate frontend calls it.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins.length ? allowedOrigins : false, credentials: true }));
app.use(express.json({
    verify: (req, res, buf) => {
        if (req.originalUrl.startsWith('/api/stripe/webhook')) {
            req.rawBody = buf.toString();
        }
    }
}));
app.use(express.urlencoded({ extended: true }));

// Establishes req.user for every request from the signed session cookie. It does
// not block anything by itself; each route decides who may call it.
app.use(attachSession);

// Reached only when the request actually arrived: reports the path the host gave
// the app, which is how a rewrite that mangles the URL shows up. Registered on
// both forms because a host may pass the destination path rather than the
// original one.
app.get(['/health', '/api/health'], (req, res) => {
    res.json({ ok: true, path: req.url });
});

// Serve static files from the frontend directory
app.use(express.static(path.join(__dirname, 'LUMINA')));

// Serve uploads
app.use('/uploads', express.static(path.join(__dirname, 'backend/uploads'), {
    setHeaders: (res) => {
        // Uploads are images only (enforced by the multer fileFilter in api.js)
        // and are never sniffed as another type.
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
    }
}));

// API Routes
app.use('/api', apiRoutes);

// Fallback for HTML files
app.get('*', (req, res) => {
    // If it's an API request that wasn't handled, return 404
    if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'API route not found' });
    }
    // Otherwise serve index.html or the requested file if it exists
    res.sendFile(path.join(__dirname, 'LUMINA', 'index.html'));
});

// Error Handling Middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
});

if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => {
        console.log(`Server is running on http://localhost:${PORT}`);
    });
}

module.exports = app;
