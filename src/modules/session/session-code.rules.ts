import { BadRequestException } from '@nestjs/common';
import { formatDate } from '../../common/dates/format';
import { ErrorCode } from '../../common/errors/error-codes';
import { STARTABLE_STATUSES } from '../trainer-app/trainer-view';

/**
 * Refuses a wrong code and names the field it was typed into. It never says
 * what the right one is, nor that the value was the session's other code.
 */
export function requireCode(
  field: 'Start OTP' | 'End OTP',
  expected: string | null,
  given: string,
): void {
  if (!expected || expected !== given) {
    throw new BadRequestException({
      code: ErrorCode.OTP_INVALID,
      message: `Incorrect ${field}`,
    });
  }
}

interface DatedSession {
  status: string;
  sessionDate: Date;
}

const refusal = (message: string) =>
  new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, message });

/** Why a session cannot be started now, in words for the trainer. */
export function startRefusal(session: DatedSession, today: Date) {
  if (session.status === 'IN_PROGRESS') {
    return refusal('This session has already started');
  }

  if (session.sessionDate.getTime() !== today.getTime()) {
    return refusal(
      `This session can only be started on its own day, ${formatDate(session.sessionDate)}`,
    );
  }

  return refusal(`A ${session.status} session cannot be started`);
}

/** Why a session cannot be ended now. */
export function endRefusal(session: DatedSession, today: Date) {
  if (session.sessionDate.getTime() > today.getTime()) {
    return refusal(
      `This session is on ${formatDate(session.sessionDate)} and cannot be completed before that day`,
    );
  }

  return (STARTABLE_STATUSES as readonly string[]).includes(session.status)
    ? refusal('Start this session with the Start OTP before ending it')
    : refusal(`A ${session.status} session cannot be completed`);
}
