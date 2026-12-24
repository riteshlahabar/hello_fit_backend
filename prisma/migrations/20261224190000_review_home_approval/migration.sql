-- Admin approval to show a customer's review on the website home page (PDF
-- US-A10). Its own flag: `state` still decides the trainer profile. NULL = not
-- on the home page, so every existing review starts there.
ALTER TABLE "reviews" ADD COLUMN "home_approved_at" TIMESTAMP(3);
ALTER TABLE "reviews" ADD COLUMN "home_approved_by_id" UUID;

ALTER TABLE "reviews" ADD CONSTRAINT "reviews_home_approved_by_id_fkey" FOREIGN KEY ("home_approved_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
