import { Injectable, Logger } from '@nestjs/common';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { BookingService } from '../booking/booking.service';
import { markBookingPaid } from '../booking/mark-paid';
import { InvoiceService } from './invoice.service';
import { LatePaymentService } from './late-payment.service';
import { BY_SYSTEM, alreadyPaid } from './payment-claim';
import { PaymentRepository } from './payment.repository';

/** Settling a captured gateway payment. */
@Injectable()
export class PaymentSettlementService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('PaymentService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: PaymentRepository,
    private readonly booking: BookingService,
    private readonly invoices: InvoiceService,
    private readonly late: LatePaymentService,
  ) {}

  /**
   * Shared settlement path for the client verify and the webhook: mark the
   * payment captured, raise the invoice, then confirm the booking (which
   * releases its sessions into the assignment queue).
   *
   * Payment and booking are each claimed by a conditional update, so the two
   * callers arriving together settle once.
   *
   * Nothing left to confirm: the money goes back instead, once for the same
   * reason (`late-payment.service.ts`), and the answer says `refunded`.
   */
  async settle(input: {
    paymentId: string;
    bookingId: string;
    gatewayPaymentId: string;
    method?: string;
    raw: Record<string, unknown>;
    idempotencyKey?: string;
  }) {
    const booking = await this.repo.findBookingToSettle(input.bookingId);

    const settled = await this.prisma.$transaction(async (tx) => {
      const captured = await tx.payment.updateMany({
        where: { id: input.paymentId, status: { not: 'CAPTURED' } },
        data: {
          status: 'CAPTURED',
          gatewayPaymentId: input.gatewayPaymentId,
          method: input.method,
          paidAt: new Date(),
          rawPayload: input.raw as Prisma.InputJsonValue,
          idempotencyKey: input.idempotencyKey,
        },
      });
      if (captured.count === 0) return 'REPLAY' as const;

      const refund = await this.late.refuseIfGone(
        tx,
        booking.id,
        input.gatewayPaymentId,
      );
      if (refund) return { kind: 'LATE' as const, refund };

      // Paid another way meanwhile. The gateway has the money, so the capture
      // above is kept as a record; there is no second invoice.
      const sessions = await markBookingPaid(tx, booking.id, BY_SYSTEM);
      if (!sessions) return 'PAID_TWICE' as const;

      const invoice = await this.invoices.createForBooking(tx, {
        id: booking.id,
        taxableValue: Number(booking.payable) - Number(booking.tax),
        tax: Number(booking.tax),
        total: Number(booking.payable),
      });

      return { kind: 'PAID' as const, invoice, sessions };
    }, QUEUED_TRANSACTION);

    if (settled === 'REPLAY') {
      return {
        paymentId: input.paymentId,
        status: 'CAPTURED' as const,
        replayed: true,
      };
    }

    if (settled === 'PAID_TWICE') {
      this.logger.error(
        `Payment ${input.paymentId} was captured for ${booking.code}, which was already paid — it needs refunding by hand`,
      );
      throw alreadyPaid();
    }

    if (settled.kind === 'LATE') {
      await this.late.sendBack(booking, settled.refund);
      return {
        paymentId: input.paymentId,
        status: 'CAPTURED' as const,
        refunded: true,
      };
    }

    const { invoice } = settled;
    const confirmed = await this.booking.offerPaidSessions(
      booking,
      settled.sessions,
      invoice.invoiceNo,
    );

    this.logger.log(
      `Payment captured for ${booking.code}: invoice ${invoice.invoiceNo}`,
    );

    return {
      paymentId: input.paymentId,
      status: 'CAPTURED' as const,
      invoice,
      ...confirmed,
    };
  }
}
