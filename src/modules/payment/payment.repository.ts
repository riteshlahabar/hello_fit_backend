import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';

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

  async findCreated(bookingId: string) {
    return this.prisma.payment.findFirst({
      where: { bookingId, status: 'CREATED' },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(data: Prisma.PaymentUncheckedCreateInput) {
    return this.prisma.payment.create({ data });
  }

  async findByIdempotencyKey(idempotencyKey: string) {
    return this.prisma.payment.findUnique({
      where: { idempotencyKey },
      select: { id: true, status: true, bookingId: true },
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

  async findByGatewayOrder(orderId: string) {
    return this.prisma.payment.findFirst({
      where: { gatewayOrderId: orderId },
      select: { id: true, bookingId: true, status: true },
    });
  }

  async update(id: string, data: Prisma.PaymentUncheckedUpdateInput) {
    return this.prisma.payment.update({ where: { id }, data });
  }
}
