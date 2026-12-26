import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';

/** The queries on the stored webhook deliveries. */
@Injectable()
export class WebhookEventRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(provider: string, eventId: string) {
    return this.prisma.webhookEvent.findUnique({
      where: {
        provider_eventId: { provider, eventId },
      },
      select: { id: true, processedAt: true, attempts: true },
    });
  }

  async create(data: Prisma.WebhookEventUncheckedCreateInput) {
    return this.prisma.webhookEvent.create({
      data,
      select: { id: true, processedAt: true, attempts: true },
    });
  }

  async update(id: string, data: Prisma.WebhookEventUncheckedUpdateInput) {
    return this.prisma.webhookEvent.update({ where: { id }, data });
  }
}
