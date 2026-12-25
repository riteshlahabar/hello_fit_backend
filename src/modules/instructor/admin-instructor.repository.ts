import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type {
  InstructorStatus,
  KycStatus,
  OnboardingStage,
} from '../../generated/prisma/enums';
import { REGISTERED_INSTRUCTOR } from './registration';

/**
 * The reads only the admin side makes: the applicant pipeline, one applicant's
 * offerings, and the two lookups behind an edit. No rules here. The profile and
 * document queries both sides share are in `InstructorRepository`.
 */
@Injectable()
export class AdminInstructorRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Page of the applicant pipeline, newest application first. */
  async listProfiles(filter: {
    stage?: OnboardingStage;
    kycStatus?: KycStatus;
    status?: InstructorStatus;
    branchId?: string;
    q?: string;
    skip: number;
    take: number;
  }) {
    const where: Prisma.InstructorProfileWhereInput = {
      deletedAt: null,
      // An applicant who verified an OTP and stopped is not a trainer and has
      // nothing to show (client, 02-12-2026) -> `registration.ts`.
      ...REGISTERED_INSTRUCTOR,
      ...(filter.stage && { onboardingStage: filter.stage }),
      ...(filter.kycStatus && { kycStatus: filter.kycStatus }),
      ...(filter.status && { status: filter.status }),
      ...(filter.branchId && { branchId: filter.branchId }),
      ...(filter.q && {
        OR: [
          { name: { contains: filter.q, mode: 'insensitive' } },
          { user: { mobile: { contains: filter.q } } },
        ],
      }),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.instructorProfile.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
        omit: { trainingCompletedAt: true },
        include: {
          user: { select: { id: true, mobile: true, status: true } },
          branch: { select: { id: true, name: true } },
          // What the Edit dialog's Services multi-select starts on (client,
          // 20-11-2026). Carried on the list row rather than fetched per
          // dialog: the admin panel opens Edit from the row it already has,
          // and a detail call per open would be one request per click.
          instructorServices: {
            where: { deletedAt: null, isActive: true },
            select: {
              serviceId: true,
              service: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      this.prisma.instructorProfile.count({ where }),
    ]);

    return { rows, total };
  }

  /**
   * This provider's service offerings, for the admin detail screen — PDF 6.5
   * "review provider service information".
   *
   * Includes the unapproved and the deactivated on purpose: the screen's whole
   * job is to show an administrator what is waiting for approval. Only soft
   * deletes are hidden.
   */
  listOfferings(instructorId: string) {
    return this.prisma.instructorService.findMany({
      where: { instructorId, deletedAt: null },
      select: {
        id: true,
        level: true,
        isActive: true,
        approvedAt: true,
        createdAt: true,
        service: {
          select: {
            id: true,
            name: true,
            basePrice: true,
            durationMin: true,
            isActive: true,
            category: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ approvedAt: 'asc' }, { createdAt: 'asc' }],
    });
  }

  branchExists(branchId: string) {
    return this.prisma.branch.findFirst({
      where: { id: branchId, deletedAt: null },
      select: { id: true },
    });
  }

  /**
   * Sessions still ahead of us for this teacher. Suspending someone mid-week
   * leaves customers with a booked session and nobody coming, so ops is told
   * the count before the suspension sticks.
   */
  countUpcomingSessions(instructorId: string) {
    return this.prisma.bookingSession.count({
      where: {
        instructorId,
        deletedAt: null,
        status: {
          in: [
            'CONFIRMED',
            'ASSIGNED',
            'EN_ROUTE',
            'IN_PROGRESS',
            'REASSIGNMENT_NEEDED',
            'RESCHEDULE_REQUESTED',
          ],
        },
      },
    });
  }
}
