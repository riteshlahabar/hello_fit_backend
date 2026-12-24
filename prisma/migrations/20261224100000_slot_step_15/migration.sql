-- Trainer slot times fall on 15-minute steps (client, 24-12-2026), so a slot
-- can start right after the 15-minute gap. A saved app_settings row beats
-- settings.defaults.ts, so the new default needs this as well.
-- Only a stored 30 moves: any other value was chosen, and no row or no key
-- means the default already applies.
UPDATE "app_settings"
SET "value" = jsonb_set("value"::jsonb, '{slotGranularityMin}', '15'::jsonb),
    "updated_at" = now()
WHERE "key" = 'scheduling'
  AND "value"::jsonb -> 'slotGranularityMin' = '30'::jsonb;
