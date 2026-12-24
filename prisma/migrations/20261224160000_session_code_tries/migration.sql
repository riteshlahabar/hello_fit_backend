-- Wrong tries at a session's Start OTP and End OTP (24-12-2026). A table of
-- its own, so that no route returning a session row changes shape.
CREATE TABLE "session_code_tries" (
    "session_id" UUID NOT NULL,
    "code" VARCHAR(5) NOT NULL,
    "tries" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),

    CONSTRAINT "session_code_tries_pkey" PRIMARY KEY ("session_id", "code")
);

ALTER TABLE "session_code_tries" ADD CONSTRAINT "session_code_tries_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "booking_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
