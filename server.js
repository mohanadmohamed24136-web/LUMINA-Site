const express = require('express');
const path = require('path');
const cors = require('cors');
require('dotenv').config(); // Automatically looks for .env in root

const apiRoutes = require('./backend/routes/api');
const measurementRoutes = require('./backend/routes/measurements');
const galleryRoutes = require('./backend/routes/gallery');
const designSpecRoutes = require('./backend/routes/design-specs');
const techPackRoutes = require('./backend/routes/tech-pack');
const orderPassportRoutes = require('./backend/routes/order-passport');
const orderRecordRoutes = require('./backend/routes/order-record');
const materialRoutes = require('./backend/routes/materials');
const pricingRoutes = require('./backend/routes/pricing');
const designerWorkspaceRoutes = require('./backend/routes/designer-workspace');
// Admin-only data repairs that must not wait for a database session.
const commissionRoutes = require('./backend/routes/commission');
const maintenanceRoutes = require('./backend/routes/maintenance');
// The production network: workshops as records, with a person's assignment on each order.
const workshopRoutes = require('./backend/routes/workshops');
// Designer verification, light: a portfolio, a review trail, a badge. Not a gate.
const designerVerificationRoutes = require('./backend/routes/designer-verification');
// Quotations: numbered revisions, and the one the customer actually accepted.
const quotationRoutes = require('./backend/routes/quotations');
// The AI studio: one provider, server-side keys, a limit and a history.
const aiStudioRoutes = require('./backend/routes/ai-studio');
// Fabric substitutions: proposed by the designer, approved by the customer.
const substitutionRoutes = require('./backend/routes/substitutions');
// Suppliers as their own records, linked from the fabric library.
const supplierRoutes = require('./backend/routes/suppliers');
// Analytics: counted from the rows we have, with the sample size shown.
const analyticsRoutes = require('./backend/routes/analytics');
// Occasion Studio: one group project, each participant's own fit passport.
const occasionRoutes = require('./backend/routes/occasions');
// LUMINA for Business: bulk requests, one quotation, a sample gate, delivery in batches.
const businessRoutes = require('./backend/routes/business');
// A designer's own calendar and numbers, from the rows that exist.
const designerCalendarRoutes = require('./backend/routes/designer-calendar');
// Circular: alterations, repairs and redesigns on a piece the customer received.
const circularRoutes = require('./backend/routes/circular');
// The quality passport, production monitoring and partner recommendations.
const qualityRoutes = require('./backend/routes/quality');
const productionIntelRoutes = require('./backend/routes/production-intel');
// Fit history, unusual measurement changes, and what feedback says about the numbers.
const fitIntelRoutes = require('./backend/routes/fit-intel');
// The executive dashboard: computable figures, and the ones that have no basis.
const executiveRoutes = require('./backend/routes/executive');
const { attachSession, isSecretConfigured } = require('./backend/middleware/auth');
// One rule for what a failed request says to the client, and the log line that
// keeps the real reason server-side under the same reference.
const { expressErrorHandler } = require('./backend/lib/http-errors');
// The retention the privacy policy states, run once a day by the first request
// that finds the day has turned.
const retention = require('./backend/lib/retention');

// A missing or short SESSION_SECRET used to throw here. On a serverless host the
// whole API is one function, so that throw took down every route, including the
// ones that never touch a session, and the rewrites served the static index.html
// for /api instead of JSON. It is reported loudly and the session routes fail
// closed instead: no cookie can be verified, and sign-in answers 503.
// The schema guards run at boot so a cold start leaves the database ready. On a
// serverless host the first connection can lose a race with the database waking up,
// and a single failed attempt used to leave /api/health calling a working module
// broken until somebody hit its own ready probe. One retry after a short pause costs
// nothing and removes that false alarm; a real failure is still reported.
function bootSchemaGuard(label, mod) {
    const attempt = (remaining) => mod.ensureSchemaOnce().catch((err) => {
        if (remaining > 0) {
            return new Promise((resolve) => setTimeout(resolve, 1500)).then(() => attempt(remaining - 1));
        }
        console.error(label + ' schema check failed at boot; the module retries on its next request:', err && err.message);
    });
    return attempt(1);
}

// Not called at module load: on this host the connection at init time loses the race
// with the database every time, so a boot attempt only ever produced a false "failed"
// in /api/health. Each module runs its guard on the first request that needs it, and
// its own /ready probe is the truthful answer. Kept here so the retry is available if
// a host ever makes the boot attempt worthwhile.
void bootSchemaGuard;

if (!isSecretConfigured()) {
    console.error('SESSION_SECRET is missing or shorter than 32 characters. Sign-in and sessions are disabled until it is set; the rest of the site keeps serving.');
}

const app = express();
const PORT = process.env.PORT || 3000;
app.disable('x-powered-by');

// The host terminates TLS and forwards the request over plain HTTP, so the real
// scheme only arrives in X-Forwarded-Proto. Trusting exactly one hop makes
// req.protocol report https there, which is what every absolute link the app
// builds depends on: the verification mail, the password reset mail and the
// Stripe return URLs were all being written as http. With no proxy in front
// (local runs) nothing changes, because no such header is sent.
app.set('trust proxy', 1);

// Middleware
// Same-origin by default: the pages and the API are served from one host. Set
// ALLOWED_ORIGINS to a comma-separated list only if a separate frontend calls it.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins.length ? allowedOrigins : false, credentials: true }));
// A tech pack arrives as a base64 image inside a JSON body, and the default 100 kb
// parser refused it long before the route's own size check could run: a real 85 kb
// sheet came back "request entity too large". Vercel caps a request body at 4.5 MB,
// so this path gets a parser just under that and the rest keep the small default.
app.use('/api/tech-pack/read', express.json({ limit: '4mb' }));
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

// Once a day, before the request is answered: delete what the privacy policy says
// is deleted. There is no cron on this host and a serverless instance is frozen
// when the response ends, so a fire-and-forget job could be cut off half way. The
// check costs one in-process comparison on every other request.
app.use(async (req, res, next) => {
    try {
        await retention.maybeRun();
    } catch (err) {
        console.error('Retention check failed; the request continued:', err && err.message);
    }
    next();
});

// Reached only when the request actually arrived: reports the path the host gave
// the app, which is how a rewrite that mangles the URL shows up. Registered on
// both forms because a host may pass the destination path rather than the
// original one.
app.get(['/health', '/api/health'], (req, res) => {
    // Counts only, no messages: enough to tell whether the measurement schema
    // landed on this deployment, without putting database internals on a public
    // endpoint. The detail is behind the admin route.
    const report = measurementRoutes.schemaReport();
    const specReport = designSpecRoutes.schemaReport();
    const passportReport = orderPassportRoutes.schemaReport();
    const materialReport = materialRoutes.schemaReport();
    const pricingReport = pricingRoutes.schemaReport();
    const workspaceReport = designerWorkspaceRoutes.schemaReport();
    const workshopReport = workshopRoutes.schemaReport();
    const verificationReport = designerVerificationRoutes.schemaReport();
    const quotationReport = quotationRoutes.schemaReport();
    const aiReport = aiStudioRoutes.schemaReport();
    const substitutionReport = substitutionRoutes.schemaReport();
    const supplierReport = supplierRoutes.schemaReport();
    const occasionReport = occasionRoutes.schemaReport();
    const businessReport = businessRoutes.schemaReport();
    const circularReport = circularRoutes.schemaReport();
    res.json({
        ok: true,
        path: req.url,
        measurements: {
            state: report.state,
            applied: report.applied.length,
            failed: report.failed.length,
            errorCode: report.errorCode || null
        },
        designSpecs: {
            state: specReport.state,
            applied: specReport.applied.length,
            failed: specReport.failed.length
        },
        orderPassport: {
            state: passportReport.state,
            applied: passportReport.applied.length,
            failed: passportReport.failed.length
        },
        materials: {
            state: materialReport.state,
            applied: materialReport.applied.length,
            failed: materialReport.failed.length
        },
        pricing: {
            state: pricingReport.state,
            applied: pricingReport.applied.length,
            failed: pricingReport.failed.length
        },
        designerWorkspace: {
            state: workspaceReport.state,
            applied: workspaceReport.applied.length,
            failed: workspaceReport.failed.length
        },
        suppliers: {
            state: supplierReport.state,
            applied: (supplierReport.applied || []).length,
            failed: (supplierReport.failed || []).length,
            seeded: supplierReport.seeded || 0
        },
        occasions: {
            state: occasionReport.state,
            applied: (occasionReport.applied || []).length,
            failed: (occasionReport.failed || []).length
        },
        business: {
            state: businessReport.state,
            applied: (businessReport.applied || []).length,
            failed: (businessReport.failed || []).length
        },
        circular: {
            state: circularReport.state,
            applied: (circularReport.applied || []).length,
            failed: (circularReport.failed || []).length
        },
        substitutions: {
            state: substitutionReport.state,
            applied: (substitutionReport.applied || []).length,
            failed: (substitutionReport.failed || []).length
        },
        aiStudio: {
            state: aiReport.state,
            applied: (aiReport.applied || []).length,
            failed: (aiReport.failed || []).length
        },
        quotations: {
            state: quotationReport.state,
            applied: (quotationReport.applied || []).length,
            failed: (quotationReport.failed || []).length
        },
        designerVerification: {
            state: verificationReport.state,
            applied: (verificationReport.applied || []).length,
            failed: (verificationReport.failed || []).length
        },
        productionPartners: {
            state: workshopReport.state,
            applied: (workshopReport.applied || []).length,
            failed: (workshopReport.failed || []).length,
            seeded: workshopReport.seeded || 0
        }
    });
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
// The measurement routes are mounted first: they own /api/measurements and
// nothing in api.js answers those paths.
app.use('/api', measurementRoutes.router);
// The gallery of finished pieces: public list, customer consent, admin review.
app.use('/api', galleryRoutes.router);
app.use('/api', designSpecRoutes.router);
app.use('/api', techPackRoutes);
app.use('/api', orderPassportRoutes.router);
app.use('/api', orderRecordRoutes.router);
app.use('/api', materialRoutes.router);
app.use('/api', pricingRoutes.router);
// The designer workspace: real order counts, deadlines, earnings, and capacity.
app.use('/api', designerWorkspaceRoutes.router);
app.use('/api', commissionRoutes.router);
app.use('/api', maintenanceRoutes.router);
app.use('/api', workshopRoutes.router);
app.use('/api', designerVerificationRoutes.router);
app.use('/api', quotationRoutes.router);
app.use('/api', aiStudioRoutes.router);
app.use('/api', substitutionRoutes.router);
app.use('/api', supplierRoutes.router);
app.use('/api', analyticsRoutes.router);
app.use('/api', occasionRoutes.router);
app.use('/api', businessRoutes.router);
app.use('/api', designerCalendarRoutes.router);
app.use('/api', circularRoutes.router);
app.use('/api', qualityRoutes.router);
app.use('/api', fitIntelRoutes.router);
app.use('/api', executiveRoutes.router);
app.use('/api', productionIntelRoutes.router);
app.use('/api', apiRoutes);
// The cron route: one authenticated endpoint that runs whatever job is due.
app.use('/api', require('./backend/routes/cron').router);

// An API path that no route matched answers in JSON for every method. Only GET
// used to be handled, so a POST to an unknown path fell through to Express and
// returned an HTML error page to a fetch() caller.
app.all('/api/*', (req, res) => {
    res.status(404).json({ error: 'API route not found' });
});

// Anything that is not a real file is a missing page. This used to answer 200
// with the home page, so a dead link or a typo looked like a working page to a
// visitor, a crawler and a link checker alike.
app.get('*', (req, res) => {
    res.status(404).sendFile(path.join(__dirname, 'LUMINA', '404.html'));
});

// Error Handling Middleware. A thrown error used to reach the client as
// "Internal Server Error" with the raw message beside it; now the client gets a
// sentence and a reference, and the message stays in the log.
app.use(expressErrorHandler);

if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => {
        console.log(`Server is running on http://localhost:${PORT}`);
    });
}

module.exports = app;
