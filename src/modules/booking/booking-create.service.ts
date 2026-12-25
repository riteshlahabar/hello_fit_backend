import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { QuestionAnswerService } from '../questionnaire/question-answer.service';
import { buildOccurrences } from './booking-occurrences';
import { BookingQuoteService } from './booking-quote.service';
import { BookingSlotCheckService } from './booking-slot-check.service';
import { BookingWriterService } from './booking-writer.service';
import { BookingNotifications } from './booking.notifications';
import {
  quote as computeQuote,
  splitSessionValues,
} from './pricing.calculator';
import { PricingResolver } from './pricing.resolver';
import type { CreateBookingDto } from './dto/booking.dto';

/** Creating a booking: the checks and the price, then the write. */
@Injectable()
export class BookingCreateService {
  private readonly logger = new Logger('BookingService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly pricing: PricingResolver,
    private readonly quotes: BookingQuoteService,
    private readonly slotCheck: BookingSlotCheckService,
    private readonly writer: BookingWriterService,
    private readonly notifier: BookingNotifications,
    private readonly questionnaire: QuestionAnswerService,
  ) {}

  /**
   * Creates the booking and its sessions in one transaction (spec 3.1 step
   * 10). The slot is re-validated inside the transaction: the list the
   * customer saw may be seconds old, and two customers can race for the last
   * slot.
   *
   * The booking lands in PENDING_PAYMENT with holdExpiresAt set; the expiry
   * job releases it if payment never arrives.
   */
  async create(customerId: string, dto: CreateBookingDto) {
    const payment = this.settings.get('payment');
    const basis = await this.pricing.resolve(dto);
    const { service, pkg } = basis;

    // BEFORE_TRAINER answers: optional until `cust` step 4, complete when sent.
    const answers = await this.questionnaire.prepareBeforeTrainer(
      dto.answers,
      dto.instructorId,
    );

    const address = await this.prisma.address.findFirst({
      where: { id: dto.addressId, customerId, deletedAt: null },
      select: { id: true },
    });

    if (!address) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Address not found on your account',
      });
    }

    const occurrences = buildOccurrences(dto, pkg, service.durationMin);

    if (occurrences.length === 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'No valid session dates were produced for this booking',
      });
    }

    // Free sessions are occurrences too, so the paid count is the package's
    // own figure — never the length of the list.
    const freeSessionCount = Math.min(
      basis.freeSessionCount,
      Math.max(occurrences.length - basis.paidSessionCount, 0),
    );
    const sessionCount = occurrences.length - freeSessionCount;

    const undiscounted = computeQuote(
      { ...this.quotes.quoteInput(basis), sessionCount },
      payment,
    );

    // The coupon is re-validated here, not trusted from the quote the app
    // showed: it may have expired or run out since.
    const { discount, applied } = await this.quotes.resolveDiscount(
      customerId,
      dto,
      undiscounted.grossAmount + undiscounted.addonAmount,
    );

    const breakup = computeQuote(
      { ...this.quotes.quoteInput(basis), sessionCount, discount },
      payment,
    );

    // Values that sum back exactly to the gross. The trainer earns on these,
    // so a coupon does not lower them, and a refund goes by what was paid
    // instead (`paid-share.ts`). The free sessions carry zero: the customer is not
    // charged and the provider is not paid for them.
    const sessionValues = splitSessionValues(
      breakup.grossAmount,
      sessionCount,
      freeSessionCount,
    );

    await this.slotCheck.assertTeacherFree(
      dto,
      service.id,
      address.id,
      occurrences,
    );

    const holdExpiresAt = new Date(
      Date.now() + payment.slotHoldMinutes * 60_000,
    );

    const booking = await this.writer.write({
      customerId,
      dto,
      basis,
      address,
      occurrences,
      sessionCount,
      breakup,
      sessionValues,
      applied,
      answers,
      holdExpiresAt,
    });

    this.logger.log(
      `Booking ${booking.code} created: ${sessionCount} session(s), payable ${breakup.payable}`,
    );

    // After the commit, never inside it: the slot is held and the customer is
    // waiting on the response, so the reminder to pay must not be able to
    // roll the booking back (US-C14: "delivery failures do not incorrectly
    // change the booking status").
    await this.notifier.created(booking.id, payment.slotHoldMinutes);

    return {
      id: booking.id,
      code: booking.code,
      payable: booking.payable,
      paymentStatus: booking.paymentStatus,
      holdExpiresAt: booking.holdExpiresAt,
      breakup,
      sessions: booking.sessions.map((session) => ({
        id: session.id,
        sequence: session.sequence,
        sessionDate: session.sessionDate,
        fromMinute: session.fromMinute,
        toMinute: session.toMinute,
        status: session.status,
        sessionValue: session.sessionValue,
      })),
    };
  }
}
