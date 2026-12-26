import { Injectable } from '@nestjs/common';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingService } from '../booking/booking.service';
import { markBookingPaid } from '../booking/mark-paid';
import { WalletService } from '../wallet/wallet.service';
import { InvoiceService } from './invoice.service';
import { BY_SYSTEM, alreadyPaid } from './payment-claim';
import { UnpaidBookingService } from './unpaid-booking.service';

/** Paying a booking from the wallet. */
@Injectable()
export class PaymentWalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly unpaid: UnpaidBookingService,
    private readonly booking: BookingService,
    private readonly wallet: WalletService,
    private readonly invoices: InvoiceService,
  ) {}

  /**
   * Pays entirely from wallet balance — no gateway involved. Used when the
   * customer has enough credit, typically after a refund.
   *
   * One transaction, and the booking is claimed before the wallet is touched:
   * whatever fails, nothing was taken and the booking is still unpaid.
   */
  async payFromWallet(customerId: string, bookingId: string) {
    const booking = await this.unpaid.requireUnpaidBooking(
      customerId,
      bookingId,
    );
    await this.unpaid.assertNothingPending(booking.id);
    const amount = Number(booking.payable);

    const paid = await this.prisma.$transaction(async (tx) => {
      const sessions = await markBookingPaid(tx, booking.id, BY_SYSTEM, [
        'FAILED',
      ]);
      if (!sessions) throw alreadyPaid();

      // A short balance throws here and undoes the claim above.
      await this.wallet.debit(
        {
          customerId,
          amount,
          source: 'BOOKING_PAYMENT',
          referenceType: 'booking',
          referenceId: booking.id,
          reason: `Payment for ${booking.code}`,
        },
        tx,
      );

      const payment = await tx.payment.create({
        data: {
          bookingId: booking.id,
          gateway: 'WALLET',
          amount,
          status: 'CAPTURED',
          method: 'wallet',
          paidAt: new Date(),
        },
      });

      const invoice = await this.invoices.createForBooking(tx, {
        id: booking.id,
        taxableValue: Number(booking.payable) - Number(booking.tax),
        tax: Number(booking.tax),
        total: Number(booking.payable),
      });

      return { sessions, payment, invoice };
    }, QUEUED_TRANSACTION);

    const confirmed = await this.booking.offerPaidSessions(
      booking,
      paid.sessions,
      paid.invoice.invoiceNo,
    );

    return {
      paymentId: paid.payment.id,
      status: 'CAPTURED',
      invoice: paid.invoice,
      ...confirmed,
    };
  }
}
