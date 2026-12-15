-- No travel gap between sessions (client, 15-12-2026). A saved app_settings
-- row beats settings.defaults.ts, so the new default of 0 needs this as well.
-- No row means the default already applies, and nothing is updated.
UPDATE "app_settings"
SET "value" = jsonb_set("value"::jsonb, '{defaultTravelBufferMin}', '0'::jsonb),
    "updated_at" = now()
WHERE "key" = 'scheduling';
