import { Injectable } from '@nestjs/common';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type {
  NotificationChannel,
  NotificationStatus,
} from '../../generated/prisma/enums';

/** The outbox, and the device tokens it sends to. */
@Injectable()
export class NotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ------------------------------------------------------------------ outbox

  /**
   * Enqueues many rows at once. `createMany` rather than a loop because an
   * event fanning out to three audiences on four channels is a dozen rows and
   * this sits on the request path of a booking.
   */
  enqueue(
    rows: Prisma.NotificationOutboxUncheckedCreateInput[],
    db: Pick<Prisma.TransactionClient, 'notificationOutbox'> = this.prisma,
  ) {
    return db.notificationOutbox.createMany({ data: rows });
  }

  together(write: (tx: Prisma.TransactionClient) => Promise<void>) {
    return this.prisma.$transaction(write, QUEUED_TRANSACTION);
  }

  /** Everything due, oldest first. The dispatch cron's only query. */
  findDue(limit: number, now: Date) {
    return this.prisma.notificationOutbox.findMany({
      where: { status: 'QUEUED', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
      include: {
        user: {
          select: {
            id: true,
            mobile: true,
            email: true,
            language: true,
            devices: {
              where: { revokedAt: null, fcmToken: { not: null } },
              select: { id: true, fcmToken: true },
            },
          },
        },
      },
    });
  }

  /**
   * Takes a due row for sending. False when another API process has it: the
   * row is no longer as it was read. The try is counted here, so a row whose
   * send was cut short shows one more try and no error.
   */
  async claimOutbox(
    row: { id: string; attempts: number; nextAttemptAt: Date },
    leaseUntil: Date,
  ): Promise<boolean> {
    const taken = await this.prisma.notificationOutbox.updateMany({
      where: {
        id: row.id,
        status: 'QUEUED',
        attempts: row.attempts,
        nextAttemptAt: row.nextAttemptAt,
      },
      data: {
        attempts: { increment: 1 },
        nextAttemptAt: leaseUntil,
        lastError: null,
      },
    });
    return taken.count === 1;
  }

  markOutbox(
    id: string,
    data: {
      status: NotificationStatus;
      attempts?: number;
      nextAttemptAt?: Date;
      sentAt?: Date;
      providerMessageId?: string | null;
      lastError?: string | null;
      suppressedReason?: string | null;
    },
  ) {
    return this.prisma.notificationOutbox.update({ where: { id }, data });
  }

  async listOutbox(filter: {
    status?: NotificationStatus;
    channel?: NotificationChannel;
    eventKey?: string;
    userId?: string;
    skip: number;
    take: number;
  }) {
    const where: Prisma.NotificationOutboxWhereInput = {
      ...(filter.status && { status: filter.status }),
      ...(filter.channel && { channel: filter.channel }),
      ...(filter.eventKey && { eventKey: filter.eventKey }),
      ...(filter.userId && { userId: filter.userId }),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.notificationOutbox.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
      }),
      this.prisma.notificationOutbox.count({ where }),
    ]);
    return { rows, total };
  }

  /** Puts a failed row back in the queue, for the admin retry button. */
  requeue(id: string) {
    return this.prisma.notificationOutbox.update({
      where: { id },
      data: {
        status: 'QUEUED',
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
      },
    });
  }

  // ---------------------------------------------------------------- devices

  /**
   * Deletes a device token FCM reported as permanently dead. The row stays —
   * it is the device record — only the token goes, so the next app launch can
   * register a fresh one against the same `(userId, deviceId)`.
   */
  clearFcmToken(deviceId: string) {
    return this.prisma.device.update({
      where: { id: deviceId },
      data: { fcmToken: null },
    });
  }
}
