import { BadRequestException, ConflictException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { allowedPayoutTransitions, canTransitionPayout } from './payout.calculator';
import type { PayoutStatus } from '../../generated/prisma/enums';

/** The changed payout, or a 409 when someone else changed it first. */
export function assertStillCurrent<T>(updated: T | null | false): T {
  if (!updated) {
    throw new ConflictException({
      code: ErrorCode.DUPLICATE_RESOURCE,
      message: 'This payout has just been updated. Refresh and check it.',
    });
  }
  return updated;
}

/** Refuses a status change the payout status machine does not allow. */
export function assertTransition(from: PayoutStatus, to: PayoutStatus): void {
  if (!canTransitionPayout(from, to)) {
    throw new BadRequestException({
      code: ErrorCode.PAYOUT_TRANSITION_INVALID,
      message: `A ${from} payout cannot become ${to}`,
      details: allowedPayoutTransitions(from),
    });
  }
}
