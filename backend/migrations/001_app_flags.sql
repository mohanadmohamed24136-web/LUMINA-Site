-- Runtime switches, so a decision can be changed without a deploy.
--
-- A flag is a name and a value, with who last changed it and when. Nothing reads a
-- flag yet; the readers arrive with the code that needs them, and each one names the
-- flag it reads rather than looking flags up by guesswork.
CREATE TABLE IF NOT EXISTS app_flags (
    name VARCHAR(80) NOT NULL PRIMARY KEY,
    value VARCHAR(200) NOT NULL,
    note VARCHAR(300) NULL,
    updated_by VARCHAR(255) NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
