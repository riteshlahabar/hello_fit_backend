import { HttpException, Injectable } from '@nestjs/common';
import { sessionStartsAt } from '../../common/dates/calendar';
import type { Prisma } from '../../generated/prisma/client';
import { BookingSlotCheckService } from './booking-slot-check.service';
import { HOLD_RAN_OUT } from './late-payment';

type Tx = Prisma.TransactionClient;

const WHAT_IT_NEEDS = {
  id: true,
  serviceId: true,
  addressId: true,
  paymentStatus: true,
  deletedAt: true,
  sessions: {
    where: { deletedAt: null },
    orderBy: { sequence: 'asc' },
    select: {
      id: true,
      status: true,
      cancelReason: true,
      instructorId: true,
      sessionDate: true,
      fromMinute: true,
      toMinute: true,
    },
  },
} satisfies Prisma.BookingSelect;

type Released = Prisma.BookingGetPayload<{ select: typeof WHAT_IT_NEEDS }>;

/** Takes back the slot of a booking whose hold ran out before its money came. */
@Injectable()
export class BookingReviveService {
  constructor(private readonly slotCheck: BookingSlotCheckService) {}

  /**
   * `REVIVED`: every session is held again, for `markBookingPaid` to confirm.
   * `TAKEN`: one of them cannot be had any more, so none is.
   * `CANCELLED`: somebody ended this booking on purpose, and it stays ended.
   *
   * Inside the payment's transaction, **with the booking locked**. The check
   * is the one a new booking passes, under the same trainer lock, so a
   * customer booking that time now gets it or finds it gone, never both.
   */
  async revive(
    tx: Tx,
    bookingId: string,
  ): Promise<'REVIVED' | 'TAKEN' | 'CANCELLED'> {
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: WHAT_IT_NEEDS,
    });

    if (!ranOut(booking)) return 'CANCELLED';

    const now = new Date();
    const passed = booking.sessions.some(
      (row) => sessionStartsAt(row.sessionDate, row.fromMinute) <= now,
    );
    if (passed || !(await this.isFree(tx, booking))) return 'TAKEN';

    await this.holdAgain(tx, booking);
    return 'REVIVED';
  }

  private async isFree(tx: Tx, booking: Released): Promise<boolean> {
    // Sorted, so that two payments lock two trainers in the same order.
    const trainers = [
      ...new Set(booking.sessions.map((row) => row.instructorId ?? '')),
    ].sort((a, b) => a.localeCompare(b));

    try {
      for (const trainer of trainers.filter(Boolean)) {
        await this.slotCheck.assertTeacherFree(
          tx,
          { instructorId: trainer },
          booking.serviceId,
          booking.addressId,
          booking.sessions
            .filter((row) => row.instructorId === trainer)
            .map((row) => ({
              date: row.sessionDate,
              fromMinute: row.fromMinute,
              toMinute: row.toMinute,
            })),
        );
      }
      return true;
    } catch (error) {
      // Its refusals are answers. A database fault is not: that one goes up,
      // and the gateway reports the payment again.
      if (error instanceof HttpException) return false;
      throw error;
    }
  }

  private async holdAgain(tx: Tx, booking: Released): Promise<void> {
    await tx.booking.update({
      where: { id: booking.id },
      data: { cancelReason: null },
    });
    await tx.bookingSession.updateMany({
      where: { id: { in: booking.sessions.map((row) => row.id) } },
      data: { status: 'PENDING_PAYMENT', cancelReason: null },
    });
    await tx.bookingStatusHistory.createMany({
      data: booking.sessions.map((row) => ({
        bookingId: booking.id,
        sessionId: row.id,
        fromStatus: row.status,
        toStatus: 'PENDING_PAYMENT' as const,
        actorType: 'SYSTEM' as const,
        reason: 'Paid after the hold ended; the time was still free',
      })),
    });
  }
}

/** Ended by the clock and by nothing else, every session of it. */
const ranOut = (booking: Released): boolean =>
  booking.deletedAt === null &&
  booking.paymentStatus === 'FAILED' &&
  booking.sessions.length > 0 &&
  booking.sessions.every(
    (row) =>
      row.status === 'CANCELLED_BY_ADMIN' && row.cancelReason === HOLD_RAN_OUT,
  );
