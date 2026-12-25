import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

/** What the two apps and the public profile read. */
@Injectable()
export class ReviewReadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Criteria the app renders for a direction (admin-configurable). */
  async criteriaFor(direction: 'CUSTOMER_TO_INSTRUCTOR' | 'INSTRUCTOR_TO_CUSTOMER') {
    return this.prisma.reviewCriteria.findMany({
      where: { direction, isActive: true, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        isMandatory: true,
        sortOrder: true,
      },
    });
  }

  /**
   * Sessions this author has completed but not yet reviewed. Drives the
   * "pending review" prompt in both shells.
   */
  async pendingFor(authorType: 'CUSTOMER' | 'INSTRUCTOR', authorId: string) {
    const windowDays = this.settings.get('review').windowDays;
    const since = new Date(Date.now() - windowDays * 86_400_000);

    return this.prisma.bookingSession.findMany({
      where: {
        status: 'COMPLETED',
        deletedAt: null,
        completedAt: { gte: since },
        ...(authorType === 'CUSTOMER'
          ? { booking: { customerId: authorId } }
          : { instructorId: authorId }),
        // No review from this side yet.
        reviews: { none: { authorType, deletedAt: null } },
      },
      orderBy: { completedAt: 'desc' },
      select: {
        id: true,
        sessionDate: true,
        fromMinute: true,
        completedAt: true,
        service: { select: { name: true } },
        instructor: { select: { id: true, name: true, photoUrl: true } },
        booking: {
          select: {
            id: true,
            code: true,
            customer: { select: { id: true, name: true } },
          },
        },
      },
    });
  }

  /** Public reviews of a teacher, for the profile screen. */
  async publicReviewsOf(instructorId: string, limit = 20) {
    const [aggregate, reviews] = await Promise.all([
      this.prisma.ratingAggregate.findUnique({
        where: {
          subjectType_subjectId: {
            subjectType: 'INSTRUCTOR',
            subjectId: instructorId,
          },
        },
      }),
      this.prisma.review.findMany({
        where: {
          subjectType: 'INSTRUCTOR',
          subjectId: instructorId,
          state: 'PUBLISHED',
          deletedAt: null,
        },
        orderBy: { publishedAt: 'desc' },
        take: limit,
        select: {
          id: true,
          overallRating: true,
          comment: true,
          tags: true,
          photos: true,
          recommendAgain: true,
          publishedAt: true,
          reply: true,
          repliedAt: true,
          criteriaScores: {
            select: {
              score: true,
              criteria: { select: { name: true, slug: true } },
            },
          },
        },
      }),
    ]);

    return {
      aggregate: aggregate ?? {
        ratingAvg: 0,
        ratingCount: 0,
        criteriaAverages: {},
        distribution: {},
      },
      reviews,
    };
  }

  /**
   * What a teacher may see about a customer before arriving (spec 4.3): the
   * trust band and advisory tags only — never the score, the comments or
   * another teacher's confidential note.
   */
  async customerAdvisoryFor(customerId: string) {
    const [profile, recent] = await Promise.all([
      this.prisma.customerProfile.findUnique({
        where: { id: customerId },
        select: { trustBand: true },
      }),
      this.prisma.review.findMany({
        where: {
          subjectType: 'CUSTOMER',
          subjectId: customerId,
          state: 'PUBLISHED',
          deletedAt: null,
        },
        orderBy: { publishedAt: 'desc' },
        take: 20,
        select: { tags: true },
      }),
    ]);

    const tagCounts = new Map<string, number>();
    for (const review of recent) {
      for (const tag of review.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }

    return {
      trustBand: profile?.trustBand ?? 'NEW',
      advisoryTags: [...tagCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([tag, count]) => ({ tag, count })),
    };
  }
}
