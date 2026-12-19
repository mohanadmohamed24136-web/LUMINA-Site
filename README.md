# LUMINA - Future of Fashion Architecture

LUMINA is a high-end, cyberpunk-inspired fashion platform where designers (Architects) can manifest their assets and customers can acquire them via secure neural links (Stripe).

## Deployment Instructions

### 1. Prerequisites
- Node.js installed on your server.
- MySQL Database.
- Stripe Account (for payments).
- Gmail Account (for sending automated emails).

### 2. Database Setup
1. Create a new MySQL database named `lumina_db`.
2. Run the following command to initialize the tables:
   ```bash
   node migrate_real_subscription.js
   ```

### 2a. Schema changes from now on
A new schema change is a numbered file in `backend/migrations`, named `NNN_what_it_does.sql`,
and it is applied by a person, on purpose:

```bash
npm run migrate:dry   # show what would be applied, change nothing
npm run migrate       # apply what is pending, record it in schema_migrations
```

The runner creates `schema_migrations` (version, name, checksum, statements, duration,
applied_at), applies pending files in numeric order, and refuses to run if a file that
was already applied has been edited since. Every migration is written to be safe to run
twice, because TiDB commits DDL immediately: a migration that dies half way is finished
by running the command again rather than rolled back.

The guarded ALTERs that run at boot are untouched and stay until pre-launch, by the
owner's decision. They and this runner do not touch each other: the runner only reads
and writes `schema_migrations`, and a migration must never repeat a column that a boot
ALTER adds.

### 3. Environment Configuration
1. Copy `backend/.env.example` to `.env` in the project root. The server loads
   `.env` from the directory it is started in, which is the root, not `backend/`.
2. Fill in your credentials:
   - `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`: your MySQL details.
     `DB_PORT` defaults to 3306. Set `DB_SSL=true` only if your MySQL requires TLS
     (TiDB Cloud, PlanetScale); a plain local MySQL refuses the connection with it on.
   - `SESSION_SECRET`: required, at least 32 characters. The server refuses to start
     without it. Generate one with
     `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
   - `EMAIL_USER`, `EMAIL_PASS`: the Gmail account and its App Password.
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`: leave empty until a payment
     provider is chosen; card routes answer 503 while they are unset.
   - `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`: optional, for server-side
     Workers AI image generation. Keep the token only in the server environment,
     never in browser code. When unset, the AI Studio clearly reports use of its
     Pollinations fallback.
   - `SIMULATED_PAYMENT`: leave it `false`. Set it to `true` only to walk checkout
     end to end without a payment provider: the order is stored, stock moves, the
     receipt and the designer alert send, and the order, both mails and both portals
     say it is a test payment. No money is taken. With it off, the simulated route
     answers 503 and checkout stores the order as pending and charges nothing.

### 4. Installation
```bash
npm install
```
There is one package.json, at the root; `backend/` has no dependencies of its own.

### 5. Running the Application
To start the server:
```bash
node server.js
```
The site will be available at `http://localhost:3000`.

### 6. Production Notes
- Ensure you have a valid SSL certificate (HTTPS) for Stripe Webhooks to work correctly in production.
- Update `FRONTEND_URL` in `.env` to your actual domain name.
- Only the master admin emails specified in `backend/routes/api.js` will have access to the Admin Portal.

---
© 2026 LUMINA PROTOCOL | NEURAL FASHION NETWORK

## The rule that keeps features findable

A feature is not done until it has a visible entry point.

That means: a page a signed-in person can reach by clicking, from somewhere they would
naturally look, and one place per role (customer, designer, admin) that lists what is
available to that role. A route with no page, a page with no link, and a link nobody
would look for are all the same thing: not finished. `LUMINA/everything.html` is that
one place for each role, and every new feature is added to it in the same commit that
adds the feature.

