import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type { PaymentState } from '../../generated/prisma/enums';
import { LATE_REFUND } from '../booking/late-payment';

/** The payment and booking queries that run outside a transaction. */
@Injectable()
export class PaymentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findCustomerBooking(customerId: string, bookingId: string) {
    return this.prisma.booking.findFirst({
      where: { id: bookingId, customerId, deletedAt: null },
      select: {
        id: true,
        code: true,
        payable: true,
        tax: true,
        paymentStatus: true,
        holdExpiresAt: true,
      },
    });
  }

  async findBookingToSettle(bookingId: string) {
    return this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: { id: true, code: true, payable: true, tax: true },
    });
  }

  async findLatest(bookingId: string, status: PaymentState) {
    return this.prisma.payment.findFirst({
      where: { bookingId, status },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(data: Prisma.PaymentUncheckedCreateInput) {
    return this.prisma.payment.create({ data });
  }

  /** The payment an earlier verify settled or refused, on this customer's own booking. */
  async findReplay(
    customerId: string,
    bookingId: string,
    idempotencyKey: string,
  ) {
    return this.prisma.payment.findFirst({
      where: {
        idempotencyKey,
        booking: { id: bookingId, customerId, deletedAt: null },
      },
      select: { id: true, status: true },
    });
  }

  async findByOrder(bookingId: string, gatewayOrderId: string) {
    return this.prisma.payment.findFirst({
      where: {
        bookingId,
        gatewayOrderId,
      },
    });
  }

  /** The refund of a payment that came too late, when this booking had one. */
  async findLateRefund(bookingId: string) {
    return this.prisma.refund.findFirst({
      where: { bookingId, ...LATE_REFUND },
      select: { slabApplied: true, amount: true },
    });
  }

  async findByGatewayOrder(orderId: string) {
    return this.prisma.payment.findFirst({
      where: { gatewayOrderId: orderId },
      select: { id: true, bookingId: true, status: true },
    });
  }

  /**
   * Records a result unless the payment has moved on to one of `unless`: the
   * webhook can settle it while the verify is still asking the gateway.
   */
  async record(
    id: string,
    unless: PaymentState[],
    data: Prisma.PaymentUncheckedUpdateManyInput,
  ): Promise<boolean> {
    const { count } = await this.prisma.payment.updateMany({
      where: { id, status: { notIn: unless } },
      data,
    });
    return count > 0;
  }
}
