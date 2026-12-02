-- `availability_rules.range_id` — groups the rows one page-67 save created.
--
-- The trainer saves a range (From date, To date, weekdays, time slots) and that
-- becomes `weekdays x slots` rows. Ranges add up rather than replacing each
-- other (client, 02-12-2026), so a range has to be deletable as a unit without
-- touching the overlapping one beside it. `range_id` is that unit.
--
-- Written by hand rather than generated, because the table is **not empty**:
-- seven rows for one instructor (all 7 weekdays, 06:00-20:00, from 30-10-2026,
-- no end date) were hand-inserted on 31-10-2026 and no code in the repo creates
-- them. A plain `ADD COLUMN ... NOT NULL` would fail on them, and giving each
-- row a fresh uuid would turn one weekly pattern into seven undeletable
-- one-day ranges. So: add nullable, backfill one id per
-- (instructor, effective_from, effective_to) group, then enforce NOT NULL.

-- 1. Nullable first, so existing rows survive the DDL.
ALTER TABLE "availability_rules" ADD COLUMN "range_id" UUID;

-- 2. Backfill: rows that share an instructor and the same effective window were
--    one save, so they become one range. `IS NOT DISTINCT FROM` is deliberate —
--    `effective_to` is nullable and `= NULL` would never match.
UPDATE "availability_rules" AS r
SET "range_id" = g."new_range_id"
FROM (
  SELECT
    "instructor_id",
    "effective_from",
    "effective_to",
    gen_random_uuid() AS "new_range_id"
  FROM "availability_rules"
  GROUP BY "instructor_id", "effective_from", "effective_to"
) AS g
WHERE r."instructor_id" = g."instructor_id"
  AND r."effective_from" = g."effective_from"
  AND r."effective_to" IS NOT DISTINCT FROM g."effective_to";

-- 3. Now that every row has one, make it required.
ALTER TABLE "availability_rules" ALTER COLUMN "range_id" SET NOT NULL;

-- 4. Deleting or reading one range is always scoped to its owner.
CREATE INDEX "availability_rules_instructor_id_range_id_idx"
  ON "availability_rules"("instructor_id", "range_id");
