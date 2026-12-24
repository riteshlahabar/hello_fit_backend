import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import type { SupportMessageStatus } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import type { SupportMessageRow } from './support-message.view';

const ROW = {
  id: true,
  number: true,
  name: true,
  mobile: true,
  email: true,
  topic: true,
  bookingRef: true,
  message: true,
  status: true,
  createdAt: true,
  booking: { select: { code: true } },
} as const;

/** Prisma queries for `support_messages`, and nothing else. */
@Injectable()
export class SupportMessageRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.SupportMessageUncheckedCreateInput) {
    return this.prisma.supportMessage.create({
      data,
      select: { id: true, number: true, topic: true },
    });
  }

  /** The booking's id, only when it belongs to this signed-in customer. */
  async ownBookingId(userId: string, bookingId: string): Promise<string | null> {
    const row = await this.prisma.booking.findFirst({
      where: {
        id: bookingId,
        deletedAt: null,
        customer: { userId, deletedAt: null },
      },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  /** One page, newest first. `number` is unique, so no row repeats. */
  async page(
    where: Prisma.SupportMessageWhereInput,
    skip: number,
    take: number,
  ): Promise<{ rows: SupportMessageRow[]; total: number }> {
    const [rows, total] = await Promise.all([
      this.prisma.supportMessage.findMany({
        where,
        orderBy: { number: 'desc' },
        skip,
        take,
        select: ROW,
      }),
      this.prisma.supportMessage.count({ where }),
    ]);
    return { rows, total };
  }

  /** Newest first, below `number`: a message arriving mid-export moves nothing. */
  below(
    where: Prisma.SupportMessageWhereInput,
    number: number | null,
    take: number,
  ): Promise<SupportMessageRow[]> {
    return this.prisma.supportMessage.findMany({
      where: number === null ? where : { AND: [where, { number: { lt: number } }] },
      orderBy: { number: 'desc' },
      take,
      select: ROW,
    });
  }

  byId(id: string): Promise<SupportMessageRow | null> {
    return this.prisma.supportMessage.findUnique({ where: { id }, select: ROW });
  }

  /** True when this call changed the status, false when it already was so. */
  async setStatus(id: string, status: SupportMessageStatus): Promise<boolean> {
    const { count } = await this.prisma.supportMessage.updateMany({
      where: { id, status: { not: status } },
      data: { status },
    });
    return count > 0;
  }
}
