import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { bookingBlockers, openSessions } from './removal-blockers';
import { notFound, refuseIfHeld, refuseIfOpen } from './removal.errors';
import type { AdminActor } from '../instructor/instructor-actor';

/**
 * Admin delete for a booking (client, 16-12-2026).
 *
 * Soft delete of the booking and its sessions, so it leaves every list in the
 * panel, the website and both apps. Payments, invoices, refunds and earnings
 * are untouched. It never cancels or refunds: an open booking is refused, and
 * has to go through Cancel first.
 */
@Injectable()
export class BookingRemovalService {
  constructor(private readonly prisma: PrismaService) {}

  async removeBooking(id: string, reason: string, actor: AdminActor) {
    await this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id, deletedAt: null },
        select: {
          code: true,
          customerId: true,
          payable: true,
          paymentStatus: true,
        },
      });
      if (!booking) throw notFound('Booking');
      refuseIfOpen(await openSessions(tx, id));
      refuseIfHeld('booking', await bookingBlockers(tx, id));

      const deletedAt = new Date();
      await tx.bookingSession.updateMany({
        where: { bookingId: id, deletedAt: null },
        data: { deletedAt },
      });
      await tx.booking.update({ where: { id }, data: { deletedAt } });
      await tx.auditLog.create({
        data: {
          adminUserId: actor.adminUserId,
          action: 'booking.deleted',
          entityType: 'Booking',
          entityId: id,
          before: { ...booking, payable: booking.payable.toString() },
          after: { deleted: true },
          reason,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
        },
      });
    });
    return { id };
  }
}
