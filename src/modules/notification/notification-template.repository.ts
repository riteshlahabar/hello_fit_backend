import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type {
  NotificationAudience,
  NotificationChannel,
} from '../../generated/prisma/enums';

/** The admin-editable copy. */
@Injectable()
export class NotificationTemplateRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Best template for the event: the requested locale, falling back to `en`.
   * A missing template is not an error — the service falls back to the event's
   * built-in default copy, so a new event still notifies before ops writes any.
   */
  findTemplate(input: {
    eventKey: string;
    channel: NotificationChannel;
    audience: NotificationAudience;
    locale: string;
  }) {
    return this.prisma.notificationTemplate.findFirst({
      where: {
        eventKey: input.eventKey,
        channel: input.channel,
        audience: input.audience,
        locale: { in: [input.locale, 'en'] },
        isActive: true,
        deletedAt: null,
      },
      // Exact locale first: 'en' sorts before most tags, so order by whether
      // it matches rather than alphabetically.
      orderBy: { locale: input.locale === 'en' ? 'asc' : 'desc' },
    });
  }

  listTemplates(filter: { eventKey?: string; channel?: NotificationChannel }) {
    return this.prisma.notificationTemplate.findMany({
      where: {
        deletedAt: null,
        ...(filter.eventKey && { eventKey: filter.eventKey }),
        ...(filter.channel && { channel: filter.channel }),
      },
      orderBy: [{ eventKey: 'asc' }, { audience: 'asc' }, { channel: 'asc' }],
    });
  }

  findTemplateById(id: string) {
    return this.prisma.notificationTemplate.findFirst({
      where: { id, deletedAt: null },
    });
  }

  upsertTemplate(data: Prisma.NotificationTemplateUncheckedCreateInput) {
    return this.prisma.notificationTemplate.upsert({
      where: {
        eventKey_channel_audience_locale: {
          eventKey: data.eventKey,
          channel: data.channel,
          audience: data.audience,
          locale: data.locale ?? 'en',
        },
      },
      create: data,
      update: {
        title: data.title,
        body: data.body,
        deepLink: data.deepLink,
        providerRef: data.providerRef,
        isActive: data.isActive ?? true,
        deletedAt: null,
      },
    });
  }

  softDeleteTemplate(id: string) {
    return this.prisma.notificationTemplate.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
  }
}
