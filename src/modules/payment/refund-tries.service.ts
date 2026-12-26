import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { isStillOwed, lockBooking } from './refund-limit';
import {
  GIVEN_ANOTHER_WAY,
  INTERRUPTED,
  NO_PAYMENT,
  minutesAfter,
} from './refund-retry';

/** One try, held by the process that got it from `claim`. */
export interface RefundTry {
  refundId: string;
  bookingId: string;
  bookingCode: string;
  amount: number;
  /** Empty only with a `stop`. */
  paymentId: string;
  /** Which try this is, from 1. */
  number: number;
  idempotencyKey: string;
  /** Why no request may be sent any more, only asked after. */
  stop: string | null;
}

const TRIED = {
  bookingId: true,
  sessionId: true,
  amount: true,
  status: true,
  booking: { select: { code: true, payable: true } },
  send: true,
} satisfies Prisma.RefundSelect;

/**
 * Who tries which gateway refund, and when (`refund_sends`). What came of a
 * try is written by `refund-outcome.service.ts`.
 */
@Injectable()
export class RefundTriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Written with the refund, in its transaction, so that one interrupted
   * before the first try is found too. The payment is fixed here: every try
   * must be against the same one. `paidWith` when the caller knows which.
   */
  async open(
    tx: Prisma.TransactionClient,
    refundId: string,
    bookingId: string,
    paidWith?: string,
  ): Promise<void> {
    const payment = await tx.payment.findFirst({
      where: {
        bookingId,
        status: 'CAPTURED',
        gatewayPaymentId: paidWith ?? { not: null },
      },
      orderBy: { paidAt: 'desc' },
      select: { gatewayPaymentId: true },
    });
    await tx.refundSend.create({
      data: {
        refundId,
        gatewayPaymentId: payment?.gatewayPaymentId ?? null,
        nextTryAt: this.stuckAt(new Date()),
      },
    });
  }

  /** Refunds to try now, the longest waiting first. */
  async due(now: Date, limit: number): Promise<string[]> {
    const rows = await this.prisma.refundSend.findMany({
      // One the gateway has is only asked after (`pending-refund.service.ts`).
      where: {
        nextTryAt: { lte: now },
        refund: { status: { not: 'PROCESSING' } },
      },
      orderBy: { nextTryAt: 'asc' },
      take: limit,
      select: { refundId: true },
    });
    return rows.map((row) => row.refundId);
  }

  /**
   * Takes the next try, or null when it is not due or somebody else has it.
   * The booking is locked, so of two processes the second reads what the first
   * wrote. `isFirst`: only if nobody has tried yet, due or not.
   *
   * The key is stored before the request goes out: after a crash the next try
   * sends the same one.
   */
  async claim(
    refundId: string,
    now: Date,
    isFirst = false,
  ): Promise<RefundTry | null> {
    const found = await this.prisma.refund.findUnique({
      where: { id: refundId },
      select: { bookingId: true },
    });
    if (!found) return null;

    return this.prisma.$transaction(async (tx) => {
      await lockBooking(tx, found.bookingId);
      const { send, booking, ...refund } = await tx.refund.findUniqueOrThrow({
        where: { id: refundId },
        select: TRIED,
      });
      if (!send?.nextTryAt) return null;
      if (refund.status !== 'PENDING' && refund.status !== 'FAILED') return null;
      if (isFirst ? send.tries > 0 : send.nextTryAt > now) return null;

      const paymentId = send.gatewayPaymentId;
      const stop = await this.stopReason(tx, send.tries, paymentId, {
        id: refundId,
        ...refund,
        payable: booking.payable,
      });
      const number = send.tries + 1;
      const idempotencyKey = send.openKey ?? `${refundId}-${number}`;

      await tx.refundSend.update({
        where: { refundId },
        data: {
          tries: number,
          nextTryAt: this.stuckAt(now),
          ...(stop ? {} : { openKey: idempotencyKey }),
        },
      });
      // Counts against the booking's limit again while it is on its way.
      await tx.refund.update({
        where: { id: refundId },
        data: { status: 'PENDING' },
      });

      return {
        refundId,
        bookingId: refund.bookingId,
        bookingCode: booking.code,
        amount: Number(refund.amount),
        paymentId: paymentId ?? '',
        number,
        idempotencyKey,
        stop,
      };
    }, QUEUED_TRANSACTION);
  }

  private async stopReason(
    tx: Prisma.TransactionClient,
    tries: number,
    gatewayPaymentId: string | null,
    refund: Omit<Parameters<typeof isStillOwed>[1], 'gatewayPaymentId'>,
  ): Promise<string | null> {
    if (!gatewayPaymentId) return NO_PAYMENT;
    if (tries >= this.settings.get('refundRetry').maxTries) return INTERRUPTED;
    const isOwed = await isStillOwed(tx, { ...refund, gatewayPaymentId });
    return isOwed ? null : GIVEN_ANOTHER_WAY;
  }

  /** When a try starting now counts as interrupted. */
  private stuckAt(now: Date): Date {
    return minutesAfter(now, this.settings.get('refundRetry').stuckAfterMinutes);
  }
}
