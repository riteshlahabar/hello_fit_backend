-- Bank account and identity document numbers are encrypted at rest (client,
-- 24-12-2026). Ciphertext is longer than the number, so both columns widen to
-- text. No row is changed here: `npm run kyc:encrypt` needs the key.
ALTER TABLE "instructor_bank_accounts" ALTER COLUMN "account_number" SET DATA TYPE TEXT;
ALTER TABLE "documents" ALTER COLUMN "number" SET DATA TYPE TEXT;
