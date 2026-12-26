-- The tries at sending one refund through the gateway (client, 26-12-2026).
-- A table of its own, written together with the refund. Refunds that are there
-- already get no row on purpose: finance may have paid a failed one by hand,
-- and a refund without a row is never sent again.
CREATE TABLE "refund_sends" (
    "refund_id" UUID NOT NULL,
    "gateway_payment_id" VARCHAR(120),
    "tries" INTEGER NOT NULL DEFAULT 0,
    "next_try_at" TIMESTAMP(3),
    "open_key" VARCHAR(60),

    CONSTRAINT "refund_sends_pkey" PRIMARY KEY ("refund_id")
);

CREATE INDEX "refund_sends_next_try_at_idx" ON "refund_sends"("next_try_at");
CREATE INDEX "refund_sends_gateway_payment_id_idx" ON "refund_sends"("gateway_payment_id");

ALTER TABLE "refund_sends" ADD CONSTRAINT "refund_sends_refund_id_fkey"
  FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
