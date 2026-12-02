-- Registration finishes at the end of the wizard, not at the OTP
-- (client, 02-12-2026). Null = an unfinished applicant.
-- AlterTable
ALTER TABLE "instructor_profiles" ADD COLUMN     "registered_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "instructor_profiles_registered_at_idx" ON "instructor_profiles"("registered_at");

-- Backfill: every trainer past APPLIED submitted before this rule existed, so
-- they are registered. An APPLIED row is mid-wizard and stays null.
UPDATE "instructor_profiles"
   SET "registered_at" = "updated_at"
 WHERE "onboarding_stage" <> 'APPLIED';
