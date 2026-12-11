-- Per-question list of allowed trainer experience options replaces the
-- boolean restricts_trainers + the questionnaire setting (client, 11-12-2026).
ALTER TABLE "questions" ADD COLUMN "allowed_experience_options" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "questions"
SET "allowed_experience_options" = ARRAY['PT_SP_1Y_PLUS', 'PT_SP_3Y_PLUS']
WHERE "restricts_trainers" = true;

ALTER TABLE "questions" DROP COLUMN "restricts_trainers";

-- The questionnaire settings group is gone; its override row is now dead.
DELETE FROM "app_settings" WHERE "key" = 'questionnaire';
