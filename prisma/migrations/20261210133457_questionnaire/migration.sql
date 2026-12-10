-- CreateEnum
CREATE TYPE "QuestionStage" AS ENUM ('BEFORE_TRAINER', 'AFTER_BOOKING');

-- CreateEnum
CREATE TYPE "QuestionAnswerType" AS ENUM ('YES_NO', 'YES_NO_DETAILS', 'TEXT', 'MULTI_CHOICE');

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "stage" "QuestionStage" NOT NULL,
    "answer_type" "QuestionAnswerType" NOT NULL,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "restricts_trainers" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_question_answers" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "question_text" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "details" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_question_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "questions_stage_is_active_sort_order_idx" ON "questions"("stage", "is_active", "sort_order");

-- CreateIndex
CREATE INDEX "booking_question_answers_question_id_idx" ON "booking_question_answers"("question_id");

-- CreateIndex
CREATE UNIQUE INDEX "booking_question_answers_booking_id_question_id_key" ON "booking_question_answers"("booking_id", "question_id");

-- AddForeignKey
ALTER TABLE "booking_question_answers" ADD CONSTRAINT "booking_question_answers_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_question_answers" ADD CONSTRAINT "booking_question_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
