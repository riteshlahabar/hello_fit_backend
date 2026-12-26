import { BadRequestException, ConflictException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { PAID_AFTER_CANCEL } from '../booking/late-payment';

/** What every way of paying shares: who marks it paid, and the refusal. */
export const BY_SYSTEM = { actorId: '', actorType: 'SYSTEM' } as const;

export const alreadyPaid = () =>
  new ConflictException({
    code: ErrorCode.DUPLICATE_RESOURCE,
    message: 'This booking is already paid',
  });

export const notVerified = () =>
  new BadRequestException({
    code: ErrorCode.VALIDATION_FAILED,
    message: 'Payment could not be verified',
  });

/** Neither paid nor failed. Both clients show the message as it is. */
export const stillBeingConfirmed = () =>
  new ConflictException({
    code: ErrorCode.PAYMENT_PENDING,
    message:
      'Your payment is still being confirmed. Please do not pay again. Your booking updates by itself in a few minutes.',
  });

/** What the customer reads about a payment that came too late, everywhere. */
export const lateReasonText = (reason: string | null, amount: number): string =>
  (reason === PAID_AFTER_CANCEL
    ? 'Your payment reached us after this booking was cancelled.'
    : 'Your payment reached us after the time held for you had ended, and that time is no longer free.') +
  ` ₹${amount.toFixed(2)} will be sent back to the account you paid from.`;

export const paidTooLate = (refund: {
  slabApplied: string | null;
  amount: unknown;
}) =>
  new ConflictException({
    code: ErrorCode.PAYMENT_REFUNDED,
    message: lateReasonText(refund.slabApplied, Number(refund.amount)),
  });
