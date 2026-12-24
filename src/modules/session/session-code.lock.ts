import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { requireCode } from './session-code.rules';

const COLUMN = { 'Start OTP': 'START', 'End OTP': 'END' } as const;

/**
 * Checks a session's code and stops the guessing: a 4-digit code has only ten
 * thousand values. After `sessionCode.maxWrongTries` wrong ones that code of
 * that session takes no more for `sessionCode.lockMinutes`, right or wrong.
 *
 * The caller has already checked that the session is the trainer's own, so
 * nobody else can use up the tries.
 */
@Injectable()
export class SessionCodeLock {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Passes, or throws the reason in words for the trainer. */
  async check(
    sessionId: string,
    field: keyof typeof COLUMN,
    expected: string | null,
    given: string,
  ): Promise<void> {
    const key = { sessionId, code: COLUMN[field] };
    const lockedUntil = await this.takeTry(key);

    try {
      requireCode(field, expected, given);
    } catch (error) {
      if (lockedUntil) throw tooMany(field, lockedUntil);
      throw error;
    }

    await this.prisma.sessionCodeTry.deleteMany({ where: key });
  }

  /**
   * Counts the try **before** the code is looked at. Counting a wrong one
   * afterwards would let a burst of requests all be compared first.
   *
   * Returns when the wait ends if this was the last try, else null.
   */
  private async takeTry(key: { sessionId: string; code: string }) {
    const { maxWrongTries, lockMinutes } = this.settings.get('sessionCode');
    const now = new Date();

    const taken = await this.prisma.$transaction(async (tx) => {
      await tx.sessionCodeTry.createMany({ data: [key], skipDuplicates: true });
      await tx.sessionCodeTry.updateMany({
        where: { ...key, lockedUntil: { lte: now } },
        data: { tries: 0, lockedUntil: null },
      });

      const [row] = await tx.sessionCodeTry.updateManyAndReturn({
        where: { ...key, lockedUntil: null },
        data: { tries: { increment: 1 } },
        select: { tries: true },
      });
      if (!row) return null;
      if (row.tries < maxWrongTries) return { lockedUntil: null };

      const lockedUntil = new Date(now.getTime() + lockMinutes * 60_000);
      await tx.sessionCodeTry.updateMany({ where: key, data: { lockedUntil } });

      return { lockedUntil };
    });

    if (taken) return taken.lockedUntil;

    const row = await this.prisma.sessionCodeTry.findUnique({
      where: { sessionId_code: key },
      select: { lockedUntil: true },
    });

    throw tooMany(
      key.code === 'START' ? 'Start OTP' : 'End OTP',
      row?.lockedUntil ?? now,
    );
  }
}

/** Says how long, because the trainer is standing at the customer's door. */
function tooMany(field: string, lockedUntil: Date) {
  const minutes = Math.max(
    1,
    Math.ceil((lockedUntil.getTime() - Date.now()) / 60_000),
  );

  return new HttpException(
    {
      code: ErrorCode.OTP_ATTEMPTS_EXCEEDED,
      message: `Too many wrong tries for the ${field}. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}
