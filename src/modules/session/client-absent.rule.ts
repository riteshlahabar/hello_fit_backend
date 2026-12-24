import { BadRequestException } from '@nestjs/common';
import { sessionStartsAt } from '../../common/dates/calendar';
import { formatDateTime } from '../../common/dates/format';
import { ErrorCode } from '../../common/errors/error-codes';

/**
 * A client can only be absent from a session that should have begun. Marking
 * it earlier charged the customer in full for a visit still days away.
 */
export function requireStarted(
  session: { sessionDate: Date; fromMinute: number },
  now: Date = new Date(),
): void {
  const startsAt = sessionStartsAt(session.sessionDate, session.fromMinute);

  if (now.getTime() < startsAt.getTime()) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: `The client can be marked absent only after the session starts, ${formatDateTime(startsAt)}`,
    });
  }
}
