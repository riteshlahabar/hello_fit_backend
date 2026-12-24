import { Injectable } from '@nestjs/common';
import { sessionStartsAt } from '../../common/dates/calendar';
import { formatDateTime } from '../../common/dates/format';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { initialsOf, shortNameOf, slotOf } from './trainer-view';

/**
 * The sessions a trainer has started and not ended, oldest first, for the
 * app's reminder popup (client, 24-12-2026). It includes one still inside its
 * time: `endsAt` tells the app when its first popup is due.
 */
@Injectable()
export class TrainerOpenSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async list(instructorId: string) {
    const rows = await this.prisma.bookingSession.findMany({
      where: { instructorId, status: 'IN_PROGRESS', deletedAt: null },
      orderBy: [{ sessionDate: 'asc' }, { fromMinute: 'asc' }],
      select: {
        id: true,
        sessionDate: true,
        fromMinute: true,
        toMinute: true,
        durationMin: true,
        service: { select: { name: true } },
        booking: {
          select: { customer: { select: { id: true, name: true } } },
        },
      },
    });

    return {
      data: rows.map((row) => ({
        sessionId: row.id,
        client: {
          id: row.booking.customer.id,
          name: shortNameOf(row.booking.customer.name),
          initials: initialsOf(row.booking.customer.name),
        },
        service: row.service.name,
        slot: slotOf(row),
        endsAt: formatDateTime(sessionStartsAt(row.sessionDate, row.toMinute)),
      })),
      meta: {
        count: rows.length,
        remindEveryMin: this.settings.get('scheduling').endReminderEveryMin,
      },
    };
  }
}
