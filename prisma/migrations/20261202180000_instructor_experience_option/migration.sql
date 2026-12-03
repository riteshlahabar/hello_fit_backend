-- Experience + certifications -> commission (client, 02-12-2026).
--
-- Two new certificate types, because which certificate is on file decides what
-- the trainer keeps, and one column holding which experience option the trainer
-- picked on page 16. The option list itself is a setting
-- (`settings.experience.options`), so this column holds its `key` as text
-- rather than an enum that would need a migration every time the client edits
-- a label or a percent.
--
-- Nothing is backfilled: every existing trainer answered a years dropdown, not
-- these four options, and inferring a certificate they never uploaded would put
-- a commission on a guess. `experienceOption` stays NULL until the trainer
-- picks one or an admin sets it. `experience_years` is untouched.

ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'PERSONAL_TRAINER_CERT';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'SPECIAL_POPULATION_CERT';

ALTER TABLE "instructor_profiles"
  ADD COLUMN IF NOT EXISTS "experience_option" VARCHAR(40);
