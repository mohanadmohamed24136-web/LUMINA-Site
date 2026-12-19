-- The tables that let work happen because a clock said so, and let the site remember
-- what happened without a row being rewritten afterwards.
--
-- jobs: one row per registered job, holding when it last ran and how that went, so a
-- cron can ask the database what is due instead of keeping state in a process that
-- Vercel freezes between requests.
--
-- event_log: append-only. Nothing in the code updates or deletes a row here; the only
-- write is an insert. TiDB has no triggers, so that rule lives in the module, which
-- exposes record() and reads, and no update or delete at all.
--
-- daily_rollup: one row per day per metric, computed by the rollup job. Counting a
-- dashboard's numbers here keeps the read cheap and gives yesterday's figure a place
-- to be corrected without touching the orders themselves.
CREATE TABLE IF NOT EXISTS jobs (
    name VARCHAR(60) NOT NULL PRIMARY KEY,
    interval_minutes INT NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    last_started_at DATETIME NULL,
    last_finished_at DATETIME NULL,
    last_status VARCHAR(20) NULL,
    last_error VARCHAR(500) NULL,
    last_summary TEXT NULL,
    run_count INT NOT NULL DEFAULT 0,
    fail_count INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS event_log (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    occurred_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    type VARCHAR(80) NOT NULL,
    subject VARCHAR(120) NULL,
    actor VARCHAR(120) NULL,
    data_json TEXT NULL,
    KEY idx_event_type_time (type, occurred_at),
    KEY idx_event_subject (subject, occurred_at)
);

CREATE TABLE IF NOT EXISTS daily_rollup (
    day DATE NOT NULL,
    metric VARCHAR(60) NOT NULL,
    value BIGINT NOT NULL DEFAULT 0,
    computed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (day, metric)
);
