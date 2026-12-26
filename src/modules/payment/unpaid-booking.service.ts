import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { wasPaid } from '../booking/paid-status';
import { alreadyPaid, paidTooLate, stillBeingConfirmed } from './payment-claim';
import { PaymentRepository } from './payment.repository';

/** The check every payment starts with: this customer's booking, still unpaid. */
@Injectable()
export class UnpaidBookingService {
  constructor(private readonly repo: PaymentRepository) {}

  async requireUnpaidBooking(customerId: string, bookingId: string) {
    const booking = await this.requirePayable(customerId, bookingId);

    if (booking.paymentStatus === 'FAILED') {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'This booking expired before payment. Please book the slot again.',
      });
    }

    return booking;
  }

  /**
   * The same, for a payment already made: its money can come after the hold
   * ended, and the settlement decides what becomes of it then.
   */
  async requirePayable(customerId: string, bookingId: string) {
    const booking = await this.repo.findCustomerBooking(customerId, bookingId);

    if (!booking) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Booking not found',
      });
    }

    if (wasPaid(booking.paymentStatus)) {
      const late = await this.repo.findLateRefund(bookingId);
      throw late ? paidTooLate(late) : alreadyPaid();
    }

    return booking;
  }

  /** Before any new payment: money the gateway already holds must not be taken twice. */
  async assertNothingPending(bookingId: string): Promise<void> {
    if (await this.repo.findLatest(bookingId, 'AUTHORIZED')) {
      throw stillBeingConfirmed();
    }
  }
}
