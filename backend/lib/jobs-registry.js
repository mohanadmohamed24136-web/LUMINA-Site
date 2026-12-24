// Which jobs exist, and what each one actually does.
//
// Kept apart from the scheduler so the scheduler knows nothing about retention or
// rollups, and apart from the routes so requiring this file twice cannot register the
// same job twice (a Map keyed by name makes that harmless anyway).
//
// The retention job is the first customer. It used to run on the first request after
// midnight, which meant a quiet site deleted nothing: nobody visited, so the privacy
// policy's periods went unenforced. The request-triggered check stays as a safety net
// for a site with no cron; this is the path that does not depend on a visitor.

const jobs = require('./jobs');
const retention = require('./retention');
const rollup = require('./rollup');

// Daily. The window is a day because the work is a day's worth of decisions, not
// because a day is a natural unit of time for a server.
const DAY_MINUTES = 24 * 60;

if (!jobs.get('retention')) {
    jobs.register('retention', DAY_MINUTES, async () => {
        const summary = await retention.runOnce();
        return summary || { ran: false };
    });
}

// Writes yesterday, and the day before it if that day has no rows. The scheduler fires
// once a day, so a single skipped tick would otherwise leave a permanent hole.
if (!jobs.get('daily-rollup')) {
    jobs.register('daily-rollup', DAY_MINUTES, async (options) => {
        return rollup.computeYesterdayWithCatchUp(options);
    });
}

module.exports = { names: jobs.registered() };
