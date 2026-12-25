-- When a trainer was last pushed about a started session that is past its end
-- and still open (24-12-2026). A table of its own, so that no route returning
-- a session row changes shape.
CREATE TABLE "session_end_reminders" (
    "session_id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "session_end_reminders_pkey" PRIMARY KEY ("session_id")
);

ALTER TABLE "session_end_reminders" ADD CONSTRAINT "session_end_reminders_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "booking_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
