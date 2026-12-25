import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { wasPaid } from '../booking/paid-status';
import { alreadyPaid } from './payment-claim';
import { PaymentRepository } from './payment.repository';

/** The check every payment starts with: this customer's booking, still unpaid. */
@Injectable()
export class UnpaidBookingService {
  constructor(private readonly repo: PaymentRepository) {}

  async requireUnpaidBooking(customerId: string, bookingId: string) {
    const booking = await this.repo.findCustomerBooking(customerId, bookingId);

    if (!booking) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Booking not found',
      });
    }

    if (wasPaid(booking.paymentStatus)) throw alreadyPaid();

    if (booking.paymentStatus === 'FAILED') {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'This booking expired before payment. Please book the slot again.',
      });
    }

    return booking;
  }
}
