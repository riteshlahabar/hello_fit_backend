-- AlterTable
ALTER TABLE "instructor_profiles" ADD COLUMN     "current_address_line" TEXT,
ADD COLUMN     "current_city" VARCHAR(120),
ADD COLUMN     "current_landmark" VARCHAR(160),
ADD COLUMN     "current_pincode" VARCHAR(6),
ADD COLUMN     "current_same_as_permanent" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "current_state" VARCHAR(120),
ADD COLUMN     "emergency_contact_mobile" VARCHAR(15),
ADD COLUMN     "emergency_contact_name" VARCHAR(120),
ADD COLUMN     "emergency_contact_relation" VARCHAR(40);
