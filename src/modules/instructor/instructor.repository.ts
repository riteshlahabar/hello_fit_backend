import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type { KycStatus } from '../../generated/prisma/enums';

/**
 * Prisma queries for instructor profiles and their documents. No rules here.
 *
 * Documents are polymorphic by `(ownerType, ownerId)`, so **every** document
 * query in this file pins `ownerType: 'INSTRUCTOR'` and an `ownerId`. Dropping
 * either would let one teacher read another's PAN, or a customer's — the
 * ownership check is at the query, never in the controller.
 */
@Injectable()
export class InstructorRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ----------------------------------------------------------------- profile

  findProfileByUserId(userId: string) {
    return this.prisma.instructorProfile.findFirst({
      where: { userId, deletedAt: null },
      // The trainer app's Edit Profile box has to show the address already on
      // file (client, 20-11-2026); `email` lives on User, not the profile.
      // `mobile` rides along for one rule only — an emergency contact may not
      // be the trainer's own number (`profile-personal.rules.ts`) — and is
      // stripped with the rest of `user` before the response is assembled.
      include: { user: { select: { email: true, mobile: true } } },
    });
  }

  findProfileById(id: string) {
    return this.prisma.instructorProfile.findFirst({
      where: { id, deletedAt: null },
      include: {
        user: {
          select: { id: true, mobile: true, email: true, status: true },
        },
        branch: { select: { id: true, name: true } },
      },
    });
  }

  /**
   * Writes the application and grants the INSTRUCTOR role in one transaction.
   * A profile without the role would be invisible to `RolesGuard`, and the role
   * without a profile would 404 on every instructor route — the pair must land
   * together or not at all.
   *
   * An upsert, not a create: registering in the trainer app already leaves an
   * unnamed stub row (`auth/account-provisioning.ts`, client 27-11-2026), and
   * the wizard is what fills it in. `userId` is unique, so the stub is found
   * by it. The service decides whether an existing row is a stub or a real
   * application to reject.
   */
  createApplication(
    userId: string,
    data: Omit<Prisma.InstructorProfileUncheckedCreateInput, 'userId'>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { roles: true },
      });

      if (!user.roles.includes('INSTRUCTOR')) {
        await tx.user.update({
          where: { id: userId },
          data: { roles: { set: [...user.roles, 'INSTRUCTOR'] } },
        });
      }

      return tx.instructorProfile.upsert({
        where: { userId },
        create: { ...data, userId },
        update: data,
      });
    });
  }

  updateProfile(id: string, data: Prisma.InstructorProfileUpdateInput) {
    return this.prisma.instructorProfile.update({ where: { id }, data });
  }

  /** The email column lives on User, so the profile update cannot carry it. */
  updateUserEmail(userId: string, email: string) {
    return this.prisma.user.update({ where: { id: userId }, data: { email } });
  }

  // --------------------------------------------------------------- documents

  listDocuments(instructorId: string) {
    return this.prisma.document.findMany({
      where: {
        ownerType: 'INSTRUCTOR',
        ownerId: instructorId,
        deletedAt: null,
      },
      orderBy: [{ docType: 'asc' }, { createdAt: 'desc' }],
    });
  }

  findDocument(instructorId: string, documentId: string) {
    return this.prisma.document.findFirst({
      where: {
        id: documentId,
        ownerType: 'INSTRUCTOR',
        ownerId: instructorId,
        deletedAt: null,
      },
    });
  }

  // The document **writes** — replace, append and soft-delete — moved to
  // `instructor-document.repository.ts` on 01-12-2026, when certifications
  // became multi-upload and this file was already past 300 lines. Only
  // `InstructorDocumentService` called them. `verifyDocument` stays: the admin
  // review service is its caller.

  /** Verification decision plus the recomputed profile flag, atomically. */
  verifyDocument(input: {
    documentId: string;
    instructorId: string;
    verifyStatus: Prisma.DocumentUpdateInput['verifyStatus'];
    verifiedById: string | null;
    remarks?: string;
    kycStatus: KycStatus;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const document = await tx.document.update({
        where: { id: input.documentId },
        data: {
          verifyStatus: input.verifyStatus,
          verifiedById: input.verifiedById,
          verifiedAt: new Date(),
          ...(input.remarks !== undefined && { remarks: input.remarks }),
        },
      });

      await tx.instructorProfile.update({
        where: { id: input.instructorId },
        data: { kycStatus: input.kycStatus },
      });

      return document;
    });
  }
}
