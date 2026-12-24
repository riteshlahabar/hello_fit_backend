import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

/** Prisma queries for signatures. Every read is pinned to one instructor. */
@Injectable()
export class RulesSignatureRepository {
  constructor(private readonly prisma: PrismaService) {}

  findForVersion(instructorId: string, rulesVersion: string) {
    return this.prisma.instructorRulesSignature.findUnique({
      where: { instructorId_rulesVersion: { instructorId, rulesVersion } },
    });
  }

  findLatest(instructorId: string) {
    return this.prisma.instructorRulesSignature.findFirst({
      where: { instructorId },
      orderBy: { signedAt: 'desc' },
    });
  }

  create(data: { instructorId: string; rulesVersion: string; fileKey: string }) {
    return this.prisma.instructorRulesSignature.create({ data });
  }
}
