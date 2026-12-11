-- LUMINA - remove designer street addresses that older listings embedded in their titles.
--
-- Until the upload route was fixed, a listing title was stored as
--     "<design name> @ <location or designer address>"
-- so every page that shows a title also showed a street address. New uploads no
-- longer do that (backend/routes/api.js, "The listing title is the design name on
-- its own"), but rows written before the fix still carry it. This is a data fix,
-- so it is here as a statement to run, not as something the app runs on boot.
--
-- Run it against the production database when you choose. It only rewrites the
-- name column of rows whose title really looks like it has an address after the
-- " @ ", and it leaves everything else alone.

-- 0. Backup of the rows this will change, so the old titles can be restored.
CREATE TABLE IF NOT EXISTS products_name_backup_20261211 AS
SELECT id, name, NOW() AS backed_up_at
FROM products
WHERE name LIKE '% @ %'
  AND SUBSTRING_INDEX(name, ' @ ', -1) REGEXP '[0-9]';

-- 1. Preview. No changes: this is the list the update below will rewrite.
SELECT id, name AS current_name, TRIM(SUBSTRING_INDEX(name, ' @ ', 1)) AS cleaned_name
FROM products
WHERE name LIKE '% @ %'
  AND SUBSTRING_INDEX(name, ' @ ', -1) REGEXP '[0-9]'
ORDER BY id;

-- 2. The fix itself.
UPDATE products
SET name = TRIM(SUBSTRING_INDEX(name, ' @ ', 1))
WHERE name LIKE '% @ %'
  AND SUBSTRING_INDEX(name, ' @ ', -1) REGEXP '[0-9]'
  AND TRIM(SUBSTRING_INDEX(name, ' @ ', 1)) <> '';

-- 3. Check: this must return 0.
SELECT COUNT(*) AS titles_still_showing_an_address
FROM products
WHERE name LIKE '% @ %'
  AND SUBSTRING_INDEX(name, ' @ ', -1) REGEXP '[0-9]';
