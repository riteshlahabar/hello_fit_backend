-- The trainer's signature on the Rules & Regulations, given on the last step
-- of registration (client, 24-12-2026). A new table only: no existing row is
-- read or changed, so trainers already registered are untouched.

-- CreateTable
CREATE TABLE "instructor_rules_signatures" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "rules_version" VARCHAR(40) NOT NULL,
    "file_key" TEXT NOT NULL,
    "signed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instructor_rules_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "instructor_rules_signatures_instructor_id_rules_version_key" ON "instructor_rules_signatures"("instructor_id", "rules_version");

-- AddForeignKey
ALTER TABLE "instructor_rules_signatures" ADD CONSTRAINT "instructor_rules_signatures_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
