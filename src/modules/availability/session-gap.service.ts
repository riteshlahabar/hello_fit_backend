import { BadRequestException, Injectable } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { requireApproved } from './instructor-gate';
import { sessionGapError } from './session-gap';

/**
 * Page 67's break on its own, for a trainer whose hours are already saved: a
 * range save only ever adds hours, so it cannot carry this change alone.
 *
 * Sessions already booked stay where they are; the new break applies to the
 * next booking.
 */
@Injectable()
export class SessionGapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async save(userId: string, sessionGapMin: number) {
    const instructorId = await requireApproved(this.prisma, userId);
    const error = sessionGapError(
      sessionGapMin,
      this.settings.get('scheduling'),
    );

    if (error) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: error,
        details: { errors: [error] },
      });
    }

    return this.prisma.instructorProfile.update({
      where: { id: instructorId },
      data: { sessionGapMin },
      select: { sessionGapMin: true },
    });
  }
}
