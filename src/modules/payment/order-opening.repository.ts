import { Injectable } from '@nestjs/common';
import type { PaymentGateway } from '../../generated/prisma/enums';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import { lockBooking } from './refund-limit';

const OPENING = {
  id: true,
  gatewayOrderId: true,
  amount: true,
  updatedAt: true,
} as const;

/** A payment row whose gateway order is open, or is being opened. */
export interface OrderOpening {
  id: string;
  gatewayOrderId: string | null;
  amount: unknown;
  updatedAt: Date;
  /** This request is the one that has to open it. */
  isMine: boolean;
}

/**
 * Who opens the gateway order of a booking: the payment row is written first,
 * without an order id, and whoever wrote it asks the gateway. So no database
 * transaction is held open while the gateway answers.
 */
@Injectable()
export class OrderOpeningRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The booking's open payment, or a new one that is the caller's to open. An
   * opening untouched since `cutShortBefore` is taken over: its request died.
   */
  claim(
    bookingId: string,
    fresh: { gateway: PaymentGateway; amount: number },
    cutShortBefore: Date,
  ): Promise<OrderOpening> {
    return this.prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      const found = await tx.payment.findFirst({
        where: { bookingId, status: 'CREATED' },
        orderBy: { createdAt: 'desc' },
        select: OPENING,
      });
      if (!found) {
        const made = await tx.payment.create({
          data: { bookingId, ...fresh, status: 'CREATED' },
          select: OPENING,
        });
        return { ...made, isMine: true };
      }
      if (found.gatewayOrderId || found.updatedAt > cutShortBefore) {
        return { ...found, isMine: false };
      }
      const taken = await tx.payment.update({
        where: { id: found.id },
        data: { amount: fresh.amount, updatedAt: new Date() },
        select: OPENING,
      });
      return { ...taken, isMine: true };
    }, QUEUED_TRANSACTION);
  }

  /** False when the row was taken over meanwhile. */
  async opened(opening: OrderOpening, gatewayOrderId: string): Promise<boolean> {
    const { count } = await this.prisma.payment.updateMany({
      where: this.still(opening),
      data: { gatewayOrderId },
    });
    return count > 0;
  }

  /** The gateway opened nothing: the next request starts afresh. */
  async abandon(opening: OrderOpening): Promise<void> {
    await this.prisma.payment.deleteMany({ where: this.still(opening) });
  }

  private still({ id, updatedAt }: OrderOpening) {
    return { id, updatedAt, gatewayOrderId: null, status: 'CREATED' as const };
  }
}
