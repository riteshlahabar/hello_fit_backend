import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface CompletionExtras {
  hasBankAccount: boolean;
  hasAvailabilityRange: boolean;
}

/** Only the columns `profileCompletion` reads — not the whole profile row. */
const COMPLETION_SELECT = {
  name: true,
  photoUrl: true,
  dob: true,
  bio: true,
  experienceYears: true,
  experienceOption: true,
  qualification: true,
  specialisations: true,
  addressLine: true,
  city: true,
  pincode: true,
  emergencyContactName: true,
  emergencyContactRelation: true,
  emergencyContactMobile: true,
} as const;

/**
 * The reads behind page 24's progress ring (client, 02-12-2026).
 *
 * A file of its own rather than three more methods on
 * `instructor.repository.ts`, which is already 270 lines and on the over-200
 * list (`state/backend-conventions.md`). Prisma only — the arithmetic is in
 * `profile-completion.ts` and the composition in `profile-completion.service.ts`.
 */
@Injectable()
export class CompletionRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The two facts an `instructor_profiles` row does not carry. */
  async completionExtras(instructorId: string): Promise<CompletionExtras> {
    const [bank, ranges] = await this.prisma.$transaction([
      this.prisma.instructorBankAccount.count({ where: { instructorId } }),
      this.prisma.availabilityRule.count({
        where: { instructorId, isActive: true, deletedAt: null },
      }),
    ]);

    return { hasBankAccount: bank > 0, hasAvailabilityRange: ranges > 0 };
  }

  /** The profile subset and the documents, for the dashboard's own read. */
  profileForCompletion(instructorId: string) {
    return this.prisma.instructorProfile.findUnique({
      where: { id: instructorId },
      select: COMPLETION_SELECT,
    });
  }

  documentTypes(instructorId: string) {
    return this.prisma.document.findMany({
      where: {
        ownerType: 'INSTRUCTOR',
        ownerId: instructorId,
        deletedAt: null,
      },
      select: { docType: true, verifyStatus: true, expiryDate: true },
    });
  }
}
