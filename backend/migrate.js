// Run the migrations forward. This is the documented way to change the schema from
// now on: `npm run migrate` (add --dry-run to see what it would do).
//
// It is deliberately not called at boot. The guarded boot ALTERs keep doing what they
// do until pre-launch; this command is run by a person, on purpose, and it records
// what it applied in schema_migrations.
const pool = require('./config/db');
const migrations = require('./lib/migrations');

const dryRun = process.argv.includes('--dry-run');

migrations.runMigrations({ pool: pool, dryRun: dryRun, logger: (line) => console.log(line) })
    .then((result) => {
        if (!dryRun && result.applied.length) {
            console.log('Done. ' + result.applied.length + ' migration(s) applied.');
        }
        return pool.end();
    })
    .catch((err) => {
        console.error('Migration failed:', err.message);
        process.exitCode = 1;
        return pool.end();
    });
