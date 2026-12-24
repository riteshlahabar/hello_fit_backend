-- Messages sent from the website's Contact page (PDF 3.11, US-C16) and read on
-- Admin -> Support Messages. Additive: no existing table is changed.
CREATE TYPE "SupportTopic" AS ENUM ('BOOKING', 'PAYMENT', 'REFUND', 'TRAINER', 'ACCOUNT', 'TECHNICAL', 'OTHER');
CREATE TYPE "SupportMessageStatus" AS ENUM ('NEW', 'SOLVED');

CREATE TABLE "support_messages" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "mobile" VARCHAR(20),
    "email" VARCHAR(255),
    "topic" "SupportTopic" NOT NULL,
    "booking_id" UUID,
    "booking_ref" VARCHAR(40),
    "message" TEXT NOT NULL,
    "status" "SupportMessageStatus" NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "support_messages_number_key" ON "support_messages"("number");
CREATE INDEX "support_messages_status_idx" ON "support_messages"("status");
CREATE INDEX "support_messages_created_at_idx" ON "support_messages"("created_at");
CREATE INDEX "support_messages_booking_id_idx" ON "support_messages"("booking_id");

ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
