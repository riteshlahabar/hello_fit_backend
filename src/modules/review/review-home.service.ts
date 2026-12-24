import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { SetHomeReviewDto } from './dto/home-review.dto';
import {
  HOME_ELIGIBLE,
  OFF_HOME_PAGE,
  ON_HOME_PAGE,
  homeBlockedReason,
  publicFirstName,
} from './review-home.rules';

/** A safety limit for the website's slider, not a rule the admin sees. */
const HOME_LIMIT = 30;

export interface AdminActor {
  adminUserId: string;
  ipAddress?: string;
  requestId?: string;
}

/**
 * Which customer reviews the website home page shows. An admin ticks each one;
 * this never changes the review's state, so trainer profiles are unaffected.
 */
@Injectable()
export class ReviewHomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** For the website: only the four things a card prints. */
  async publicReviews() {
    const rows = await this.prisma.review.findMany({
      where: ON_HOME_PAGE,
      orderBy: [{ homeApprovedAt: 'desc' }, { id: 'desc' }],
      take: HOME_LIMIT,
      select: {
        authorId: true,
        overallRating: true,
        comment: true,
        session: { select: { service: { select: { name: true } } } },
      },
    });

    // `authorId` is polymorphic, so the names are a second read. A customer
    // whose account was deleted is not found, and their review is left out.
    const customers = await this.prisma.customerProfile.findMany({
      where: { id: { in: rows.map((r) => r.authorId) }, deletedAt: null },
      select: { id: true, name: true },
    });
    const nameById = new Map(customers.map((c) => [c.id, c.name]));

    return rows
      .filter((r) => nameById.has(r.authorId))
      .map((r) => ({
        rating: r.overallRating,
        text: (r.comment ?? '').trim(),
        firstName: publicFirstName(nameById.get(r.authorId)),
        serviceName: r.session.service.name,
      }));
  }

  async setOnHomePage(id: string, dto: SetHomeReviewDto, actor: AdminActor) {
    const before = await this.read(id);

    if (dto.onHomePage && before.blockedReason) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot show this review on the home page. ${before.blockedReason}.`,
      });
    }

    if (dto.onHomePage !== before.isTicked) {
      await this.write(id, dto, actor.adminUserId);
      await this.audit.record({
        ...actor,
        action: dto.onHomePage ? 'review.home_shown' : 'review.home_removed',
        entityType: 'Review',
        entityId: id,
        before: { onHomePage: before.isTicked },
        after: { onHomePage: dto.onHomePage },
      });
    }

    const after = await this.read(id);
    return {
      id,
      onHomePage: after.isTicked && !after.blockedReason,
      homeBlockedReason: after.blockedReason,
      updatedAt: after.updatedAt,
    };
  }

  /** The conditions are in the write itself, so a change in between loses. */
  private async write(id: string, dto: SetHomeReviewDto, adminUserId: string) {
    if (!dto.onHomePage) {
      await this.prisma.review.update({ where: { id }, data: OFF_HOME_PAGE });
      return;
    }

    const { count } = await this.prisma.review.updateMany({
      where: { ...HOME_ELIGIBLE, id, updatedAt: new Date(dto.updatedAt) },
      data: { homeApprovedAt: new Date(), homeApprovedById: adminUserId },
    });

    if (count === 0) {
      throw new ConflictException({
        code: ErrorCode.REVIEW_CHANGED,
        message:
          'This review changed after you opened the list. Read it again, then tick it.',
      });
    }
  }

  private async read(id: string) {
    const review = await this.prisma.review.findFirst({
      where: { id, deletedAt: null },
      select: {
        direction: true,
        state: true,
        comment: true,
        homeApprovedAt: true,
        updatedAt: true,
        _count: { select: { reports: { where: { state: 'OPEN' } } } },
      },
    });

    if (!review) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Review not found',
      });
    }

    return {
      isTicked: review.homeApprovedAt !== null,
      updatedAt: review.updatedAt,
      blockedReason: homeBlockedReason({
        ...review,
        openReports: review._count.reports,
      }),
    };
  }
}
