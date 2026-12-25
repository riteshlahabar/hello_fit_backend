import { ConflictException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';

/** What every way of paying shares: who marks it paid, and the refusal. */
export const BY_SYSTEM = { actorId: '', actorType: 'SYSTEM' } as const;

export const alreadyPaid = () =>
  new ConflictException({
    code: ErrorCode.DUPLICATE_RESOURCE,
    message: 'This booking is already paid',
  });
