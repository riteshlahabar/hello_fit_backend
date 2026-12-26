import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { QUEUED_TRANSACTION, holdLock } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import { PAID_AFTER_CANCEL, PAID_AFTER_HOLD } from '../booking/late-payment';

/** A captured payment whose customer has no word of it. */
export interface UntoldPayment {
  id: string;
  bookingId: string;
  invoiceNo: string | null;
  /** Set when it came too late: the refund it became. */
  lateReason: string | null;
  lateAmount: unknown;
}

export interface PaidBetween {
  from: Date;
  to: Date;
}

/** Finds the payments nobody told the customer of, in the outbox itself. */
@Injectable()
export class UntoldPaymentRepository {
  constructor(private readonly prisma: PrismaService) {}

  find(paid: PaidBetween, limit: number): Promise<UntoldPayment[]> {
    return untold(this.prisma, paid, Prisma.sql`TRUE`, limit);
  }

  /**
   * Runs `tell` if nobody has told the customer meanwhile. One at a time per
   * booking, so that two API processes, or two payments of one booking, do
   * not both tell.
   */
  async tellOnce(
    { id, bookingId }: UntoldPayment,
    paid: PaidBetween,
    tell: (payment: UntoldPayment) => Promise<void>,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await holdLock(tx, `payment-news:${bookingId}`);
      const [still] = await untold(tx, paid, Prisma.sql`p.id = ${id}::uuid`, 1);
      if (still) await tell(still);
    }, QUEUED_TRANSACTION);
  }
}

/**
 * A booking is confirmed to its customer once, whoever marked it paid; money
 * that came too late is told for each payment. A booking cancelled since is
 * left out: "confirmed" would be wrong by now.
 */
function untold(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  { from, to }: PaidBetween,
  only: Prisma.Sql,
  limit: number,
): Promise<UntoldPayment[]> {
  return db.$queryRaw<UntoldPayment[]>`
    SELECT p.id, b.id AS "bookingId",
           (SELECT max(i.invoice_no) FROM invoices i WHERE i.booking_id = b.id) AS "invoiceNo",
           late.reason AS "lateReason", late.amount AS "lateAmount"
    FROM payments p
    JOIN bookings b ON b.id = p.booking_id
    JOIN customer_profiles c ON c.id = b.customer_id
    LEFT JOIN LATERAL (
      SELECT r.slab_applied AS reason, r.amount
      FROM refund_sends s JOIN refunds r ON r.id = s.refund_id
      WHERE s.gateway_payment_id = p.gateway_payment_id
        AND r.slab_applied IN (${PAID_AFTER_HOLD}, ${PAID_AFTER_CANCEL})
      LIMIT 1
    ) late ON TRUE
    WHERE p.status = 'CAPTURED' AND p.paid_at > ${from} AND p.paid_at <= ${to}
      AND ${only}
      AND (late.reason IS NOT NULL OR (
        b.payment_status = 'PAID' AND b.deleted_at IS NULL AND EXISTS (
          SELECT 1 FROM booking_sessions bs
          WHERE bs.booking_id = b.id AND bs.status::text NOT LIKE 'CANCELLED%')))
      AND NOT EXISTS (
        SELECT 1 FROM notification_outbox n
        WHERE n.user_id = c.user_id
          AND n.created_at >= CASE WHEN late.reason IS NULL THEN b.created_at ELSE p.paid_at END
          AND n.event_key = CASE WHEN late.reason IS NULL
            THEN 'booking.confirmed' ELSE 'booking.payment_failed' END
          AND n.data->>'bookingCode' = b.code)
    ORDER BY p.paid_at
    LIMIT ${limit}`;
}
