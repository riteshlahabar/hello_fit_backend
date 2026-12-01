import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type { KycStatus } from '../../generated/prisma/enums';

/**
 * The three document **writes**, split out of `InstructorRepository` on
 * 01-12-2026 when certifications became multi-upload: that file was already
 * past 300 lines and this is the only caller of these methods
 * (`InstructorDocumentService`). Reads — `listDocuments`, `findDocument`,
 * `verifyDocument` — stay there, because the admin services share them.
 *
 * Every write recomputes `InstructorProfile.kycStatus` **in the same
 * transaction**, so the flag assignment filters on can never disagree with
 * the documents behind it. The caller derives the value from the document set
 * the write will produce; this file never decides it.
 *
 * Documents are polymorphic by `(ownerType, ownerId)`, so every query here
 * pins `ownerType: 'INSTRUCTOR'` and an `ownerId`.
 */
@Injectable()
export class InstructorDocumentRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Replaces any existing document of the same type — the behaviour every
   * single-upload type keeps.
   *
   * The old row is soft-deleted, not overwritten: a rejected upload and its
   * remark are evidence if the teacher disputes the decision later.
   */
  replaceDocument(input: {
    instructorId: string;
    docType: string;
    data: Omit<Prisma.DocumentUncheckedCreateInput, 'ownerType' | 'ownerId'>;
    /** Derived by the caller from the documents this write will produce. */
    kycStatus: KycStatus;
  }) {
    return this.prisma.$transaction(async (tx) => {
      await tx.document.updateMany({
        where: {
          ownerType: 'INSTRUCTOR',
          ownerId: input.instructorId,
          docType: input.docType as never,
          deletedAt: null,
        },
        data: { deletedAt: new Date() },
      });

      return this.createIn(tx, input);
    });
  }

  /**
   * Adds a document **beside** the ones already on file — certifications
   * (client, 01-12-2026). Identical to `replaceDocument` minus the
   * soft-delete, which is the whole difference between the two and the reason
   * they are two methods rather than one with a flag.
   */
  appendDocument(input: {
    instructorId: string;
    data: Omit<Prisma.DocumentUncheckedCreateInput, 'ownerType' | 'ownerId'>;
    kycStatus: KycStatus;
  }) {
    return this.prisma.$transaction((tx) => this.createIn(tx, input));
  }

  softDeleteDocument(
    documentId: string,
    kycStatus: KycStatus,
    instructorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id: documentId },
        data: { deletedAt: new Date() },
      });
      await tx.instructorProfile.update({
        where: { id: instructorId },
        data: { kycStatus },
      });
    });
  }

  /** The create-and-reflag half both writes share. */
  private async createIn(
    tx: Prisma.TransactionClient,
    input: {
      instructorId: string;
      data: Omit<Prisma.DocumentUncheckedCreateInput, 'ownerType' | 'ownerId'>;
      kycStatus: KycStatus;
    },
  ) {
    const document = await tx.document.create({
      data: {
        ...input.data,
        ownerType: 'INSTRUCTOR',
        ownerId: input.instructorId,
      },
    });

    await tx.instructorProfile.update({
      where: { id: input.instructorId },
      data: { kycStatus: input.kycStatus },
    });

    return document;
  }
}
