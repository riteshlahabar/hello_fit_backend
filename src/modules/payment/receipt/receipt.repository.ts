import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import { NOT_TAKEN } from './receipt-payment.view';

/** Everything the receipt prints, and nothing the customer may not see:
 * no `rawPayload`, no notes, no address, no other person's contact. */
const RECEIPT_SELECT = {
  invoiceNo: true,
  issuedAt: true,
  taxableValue: true,
  taxBreakup: true,
  total: true,
  booking: {
    select: {
      code: true,
      sessionCount: true,
      participantCount: true,
      grossAmount: true,
      travelCharge: true,
      addonAmount: true,
      discount: true,
      tax: true,
      walletApplied: true,
      customer: { select: { name: true } },
      service: { select: { name: true } },
      package: { select: { name: true } },
      coupon: { select: { code: true } },
      addons: {
        orderBy: { createdAt: 'asc' },
        select: {
          quantity: true,
          unitPrice: true,
          addon: { select: { name: true } },
        },
      },
      sessions: {
        where: { deletedAt: null },
        orderBy: { sequence: 'asc' },
        select: { instructor: { select: { name: true } } },
      },
      // The first capture is the one that raised the invoice; a later one is
      // a double payment kept for finance (`PaymentService.settle`).
      payments: {
        where: { status: { notIn: NOT_TAKEN } },
        orderBy: { paidAt: 'asc' },
        take: 1,
        select: {
          gateway: true,
          method: true,
          gatewayPaymentId: true,
          paidAt: true,
        },
      },
      refunds: {
        where: { status: { notIn: ['FAILED', 'REJECTED'] } },
        orderBy: { createdAt: 'asc' },
        select: {
          amount: true,
          mode: true,
          status: true,
          createdAt: true,
          processedAt: true,
        },
      },
    },
  },
} satisfies Prisma.InvoiceSelect;

export type ReceiptRecord = Prisma.InvoiceGetPayload<{
  select: typeof RECEIPT_SELECT;
}>;

@Injectable()
export class ReceiptRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The owner is in the `where`, as on every billing query. */
  findForCustomer(
    customerId: string,
    bookingId: string,
  ): Promise<ReceiptRecord | null> {
    return this.prisma.invoice.findFirst({
      where: { bookingId, booking: { customerId, deletedAt: null } },
      orderBy: { issuedAt: 'desc' },
      select: RECEIPT_SELECT,
    });
  }
}
