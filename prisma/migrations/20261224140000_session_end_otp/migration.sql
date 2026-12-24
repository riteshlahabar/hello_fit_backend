-- End OTP of a session (client, 24-12-2026). "check_in_otp" stays the Start OTP.
ALTER TABLE "booking_sessions" ADD COLUMN "check_out_otp" VARCHAR(10);

-- Every session that is not finished gets one. Start code + 1..9999, modulo
-- 10000, is always four digits and never the start code itself. Finished
-- sessions keep NULL.
UPDATE "booking_sessions"
SET "check_out_otp" = lpad(
  (
    (
      CASE WHEN "check_in_otp" ~ '^[0-9]{4}$' THEN "check_in_otp"::integer ELSE 0 END
      + 1 + floor(random() * 9999)::integer
    ) % 10000
  )::text,
  4, '0'
)
WHERE "check_out_otp" IS NULL
  AND "status" IN (
    'PENDING_PAYMENT', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS',
    'REASSIGNMENT_NEEDED', 'RESCHEDULE_REQUESTED'
  );
