import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { NotificationChannel } from '../../generated/prisma/enums';

/** What each user switched off. */
@Injectable()
export class NotificationPreferenceRepository {
  constructor(private readonly prisma: PrismaService) {}

  listPreferences(userId: string) {
    return this.prisma.notificationPreference.findMany({ where: { userId } });
  }

  /** `eventKey` of `*` means every event on the channel. */
  setPreference(input: {
    userId: string;
    channel: NotificationChannel;
    eventKey: string;
    enabled: boolean;
  }) {
    return this.prisma.notificationPreference.upsert({
      where: {
        userId_channel_eventKey: {
          userId: input.userId,
          channel: input.channel,
          eventKey: input.eventKey,
        },
      },
      create: input,
      update: { enabled: input.enabled },
    });
  }

  /** The opt-outs that apply to one user, read once per dispatch batch. */
  findDisabled(userId: string) {
    return this.prisma.notificationPreference.findMany({
      where: { userId, enabled: false },
      select: { channel: true, eventKey: true },
    });
  }
}
