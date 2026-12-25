import { BadRequestException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { allowedPayoutTransitions, canTransitionPayout } from './payout.calculator';
import type { PayoutStatus } from '../../generated/prisma/enums';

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
