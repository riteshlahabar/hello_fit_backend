import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';

/** Loads a session only when it is the teacher's own. */
@Injectable()
export class SessionOwnershipService {
  constructor(private readonly prisma: PrismaService) {}

  async requireOwnSession(
    instructorId: string,
    sessionId: string,
    extraInclude?: Record<string, unknown>,
  ) {
    const session = await this.prisma.bookingSession.findFirst({
      where: { id: sessionId, instructorId, deletedAt: null },
      ...(extraInclude ? { include: extraInclude as never } : {}),
    });

    if (!session) {
      // Deliberately "not found", not "forbidden": a teacher must not be able
      // to discover that a session exists for someone else.
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Session not found',
      });
    }

    return session;
  }
}
