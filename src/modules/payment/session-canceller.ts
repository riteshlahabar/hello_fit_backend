import { ConflictException, Injectable } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import type {
  CancelledBy,
  RefundResult,
} from '../booking/refund.calculator';
import { WalletService } from '../wallet/wallet.service';
import { refundableNow } from './refund-limit';
import { RefundTriesService } from './refund-tries.service';
import type { Prisma } from '../../generated/prisma/client';
import type { SessionStatus } from '../../generated/prisma/enums';

export interface CancelRequest {
  /** The session as it was read: it is cancelled only from this status. */
  session: { id: string; status: SessionStatus };
  booking: {
    id: string;
    code: string;
    customerId: string;
    payable: unknown;
    /** Whether the customer has paid. Nothing is refunded otherwise. */
    paid: boolean;
  };
  cancelledBy: CancelledBy;
  actorId: string;
  actorType: 'CUSTOMER' | 'INSTRUCTOR' | 'ADMIN' | 'SYSTEM';
  reason: string;
  outcome: RefundResult;
  mode: 'WALLET' | 'SOURCE';
}

export const statusFor = (by: CancelledBy) => {
  switch (by) {
    case 'CUSTOMER':
      return 'CANCELLED_BY_CUSTOMER' as const;
    case 'INSTRUCTOR':
      return 'CANCELLED_BY_TEACHER' as const;
    case 'ADMIN':
      return 'CANCELLED_BY_ADMIN' as const;
    case 'CUSTOMER_NO_SHOW':
      return 'NO_SHOW_CUSTOMER' as const;
    case 'INSTRUCTOR_NO_SHOW':
      return 'NO_SHOW_TEACHER' as const;
  }
};

/** Who loses the earning, if the session has one: every cancel but the customer's. */
const WITHHOLDS_EARNING: CancelledBy[] = [
  'INSTRUCTOR',
  'INSTRUCTOR_NO_SHOW',
  'ADMIN',
];

/**
 * Cancels one session and records its refund: the one write path, whoever
 * cancels. It runs inside the caller's transaction, **with the booking
 * locked**, so a session is never cancelled with its refund lost.
 */
@Injectable()
export class SessionCanceller {
  constructor(
    private readonly wallet: WalletService,
    private readonly tries: RefundTriesService,
  ) {}

  async cancel(tx: Prisma.TransactionClient, request: CancelRequest) {
    const { session, booking, outcome, mode } = request;
    const toStatus = statusFor(request.cancelledBy);

    const cancelled = await tx.bookingSession.updateMany({
      where: { id: session.id, status: session.status },
      data: { status: toStatus, cancelReason: request.reason },
    });

    if (cancelled.count === 0) {
      throw new ConflictException({
        code: ErrorCode.DUPLICATE_RESOURCE,
        message: 'This booking has just been updated. Refresh and check it.',
      });
    }

    const amount = booking.paid
      ? await refundableNow(tx, session.id, booking, outcome.amount)
      : 0;

    await tx.bookingStatusHistory.create({
      data: {
        bookingId: booking.id,
        sessionId: session.id,
        fromStatus: session.status,
        toStatus,
        actorType: request.actorType,
        actorId: request.actorType === 'SYSTEM' ? null : request.actorId,
        reason: request.reason,
        remark: `Slab ${outcome.slab} → ${outcome.percent}% (${amount})`,
      },
    });

    // Any pending offer for a cancelled session is moot.
    await tx.assignment.updateMany({
      where: { sessionId: session.id, response: 'PENDING' },
      data: { response: 'CANCELLED', respondedAt: new Date() },
    });

    if (WITHHOLDS_EARNING.includes(request.cancelledBy)) {
      await tx.earning.updateMany({
        where: { sessionId: session.id, status: { in: ['PENDING', 'PAYABLE'] } },
        data: {
          status: 'WITHHELD',
          withheldReason: `Session ${toStatus.toLowerCase()}`,
        },
      });
    }

    if (amount <= 0) return { refund: null, walletEntry: null, amount };

    const refund = await tx.refund.create({
      data: {
        bookingId: booking.id,
        sessionId: session.id,
        slabApplied: outcome.slab,
        amount,
        mode,
        // A wallet credit completes here; a refund to source waits on the
        // gateway (`source-refund.service.ts`).
        status: mode === 'WALLET' ? 'COMPLETED' : 'PENDING',
        ...(mode === 'WALLET' ? { processedAt: new Date() } : {}),
      },
    });

    if (mode === 'SOURCE') await this.tries.open(tx, refund.id, booking.id);

    const walletEntry =
      mode === 'WALLET'
        ? await this.wallet.credit(
            {
              customerId: booking.customerId,
              amount,
              source: 'REFUND',
              referenceType: 'refund',
              referenceId: refund.id,
              reason: `Refund for ${booking.code} (${outcome.slab})`,
            },
            tx,
          )
        : null;

    // Goodwill for provider-fault cancellations, on top of the refund.
    if (outcome.goodwillCredit > 0) {
      await this.wallet.credit(
        {
          customerId: booking.customerId,
          amount: outcome.goodwillCredit,
          source: 'GOODWILL',
          referenceType: 'session',
          referenceId: session.id,
          reason: 'Goodwill credit for a cancelled session',
        },
        tx,
      );
    }

    return { refund, walletEntry, amount };
  }
}
