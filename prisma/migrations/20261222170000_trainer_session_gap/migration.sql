-- Break between a trainer's sessions, in minutes (client, 22-12-2026).
-- NULL = the trainer never chose one, so the policy default (15) applies; 0 is
-- a real choice. A new column because "travel_buffer_min" is NOT NULL and
-- holds leftovers (30, 45) that no trainer ever chose.
ALTER TABLE "instructor_profiles" ADD COLUMN "session_gap_min" INTEGER;
