-- Trainer training (client, 24-12-2026): after approval a trainer answers
-- Yes/No questions, and only then may set availability.

-- CreateTable
CREATE TABLE "training_questions" (
    "id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "correct_answer" BOOLEAN NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "training_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "training_questions_is_active_sort_order_idx" ON "training_questions"("is_active", "sort_order");

-- AlterTable
ALTER TABLE "instructor_profiles" ADD COLUMN "training_completed_at" TIMESTAMP(3);

-- Trainers approved before this step existed count as trained. APPROVED is the
-- admin's decision; ACTIVE / SUSPENDED is a separate switch, so a suspended
-- trainer who is let back in is not asked either. Only empty dates are filled.
UPDATE "instructor_profiles"
SET "training_completed_at" = (NOW() AT TIME ZONE 'UTC')
WHERE "onboarding_stage" = 'APPROVED'
  AND "training_completed_at" IS NULL;
