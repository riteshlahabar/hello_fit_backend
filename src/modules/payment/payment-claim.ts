import { BadRequestException, ConflictException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';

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
