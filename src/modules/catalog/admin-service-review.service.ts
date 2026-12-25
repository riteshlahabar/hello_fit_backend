import { Injectable, NotFoundException } from '@nestjs/common';
import type { AdminActor } from './admin-catalog.support';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { Prisma } from '../../generated/prisma/client';
import type {
  ListServicesQueryDto,
  SetServiceVisibilityDto,
} from './dto/admin-catalog.dto';

/** Reviewing the services and showing or hiding one. */
@Injectable()
export class AdminServiceReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Read-only review (PDF 6.5, "review provider service information"). */
  async listServices(query: ListServicesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.ServiceWhereInput = {
      deletedAt: null,
      ...(query.includeInactive ? {} : { isActive: true }),
      ...(query.categoryId && { categoryId: query.categoryId }),
      ...(query.q && { name: { contains: query.q, mode: 'insensitive' } }),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          category: { select: { id: true, name: true, isActive: true } },
          _count: { select: { instructorServices: true, bookings: true } },
        },
      }),
      this.prisma.service.count({ where }),
    ]);

    return {
      rows,
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  /**
   * The one administrative lever on a service (PDF 6.5, "manage permitted
   * service visibility"). Hiding a service does not touch bookings already
   * made against it — the count is reported so the decision is informed.
   */
  async setServiceVisibility(
    id: string,
    dto: SetServiceVisibilityDto,
    actor: AdminActor,
  ) {
    const service = await this.prisma.service.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, name: true, isActive: true },
    });
    if (!service) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Service not found',
      });
    }

    const updated = await this.prisma.service.update({
      where: { id },
      data: { isActive: dto.isActive },
      include: { category: { select: { id: true, name: true } } },
    });

    const upcomingBookings = await this.prisma.bookingSession.count({
      where: {
        serviceId: id,
        deletedAt: null,
        status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'ASSIGNED'] },
      },
    });

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: dto.isActive ? 'catalog.service_shown' : 'catalog.service_hidden',
      entityType: 'Service',
      entityId: id,
      before: { isActive: service.isActive },
      after: { isActive: updated.isActive },
      reason: dto.reason,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { ...updated, upcomingBookings };
  }
}
