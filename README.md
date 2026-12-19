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

### 2b. The staging database
There is one production database and one staging database, both on the same TiDB
cluster. Staging exists so a schema change, a migration or a job can be tried against
real shapes before it touches the live site. It reads the same `DB_*` environment
variables the app reads, so no host, user or password belongs in this repository:

```bash
export DB_NAME=lumina_staging          # the app and every script below honour this
node backend/scripts/db-snapshot.js create-db lumina_staging
node backend/scripts/db-snapshot.js dump /tmp/prod.sql
node backend/scripts/db-snapshot.js restore /tmp/prod.sql lumina_staging
node backend/scripts/db-snapshot.js compare lumina_staging   # exits non-zero if any table differs
npm run migrate                                             # against staging, not production
```

**A restored copy is scrubbed, and this is not optional.** A dump of production carries
real people: names, emails, phones, shipping addresses, chat message bodies, password
hashes. Restoring it into staging puts that data in a second place, outside the privacy
policy and outside the retention job, which only ever cleans production. So the step
after every restore is:

```bash
node backend/scripts/scrub-staging.js --dry-run   # what it would replace
node backend/scripts/scrub-staging.js             # replace it
```

Then the measurements, which are a body even without a name:

```bash
node backend/scripts/jitter-measurements.js --dry-run
node backend/scripts/jitter-measurements.js
```

One transform per profile, not per field: a profile's chest, waist, hips, shoulder,
sleeve and height all move by the same small scale and offset, so the proportions the fit
logic reads stay a body's proportions, and snapshots and version history take the same
profile's transform so one person's records still agree with each other. Values keep the
precision they arrived with and are checked against the garment field ranges the app
enforces. The transform is random on the first run and thrown away, with the profile
marked in `staging_scrub_done` so a second run changes nothing: a stored transform could
be subtracted back out, and a jitter that can be undone has removed nothing.

So: after a restore, the personal columns AND the measurements are scrubbed before
staging is used for anything.

The scrub scripts refuse to run unless the database name contains `staging`, and refuse
outright if the name is `test`. It replaces every personal value with an invented one, keeps one
invented value per original so an email in `orders` still finds its user, and touches
nothing else: same rows, same keys, same statuses, same dates, same amounts. Running it
twice changes nothing the second time. Body measurement numbers are left as they are and
belong to no identity once the person's columns are gone; if they should be perturbed
too, that is a separate decision.

The staging copy was scrubbed on 2026-12-19: 674 values across 53 tables, then 109 measurement
values across 10 profiles. Every table's row count is unchanged, no production email or
phone number is left in it, and no measurement value equals the production one.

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

