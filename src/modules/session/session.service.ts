import { Injectable } from '@nestjs/common';
import { SessionCheckInService } from './session-check-in.service';
import { SessionCheckOutService } from './session-check-out.service';
import { SessionCompletionService } from './session-completion.service';
import { SessionDayService } from './session-day.service';

/**
 * What the rest of the module injects for a session. No rules here: each call
 * goes to the one service that owns it, and the comments live there.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly day: SessionDayService,
    private readonly checkIns: SessionCheckInService,
    private readonly checkOuts: SessionCheckOutService,
    private readonly completion: SessionCompletionService,
  ) {}

  todayForInstructor(instructorId: string, date?: Date) {
    return this.day.todayForInstructor(instructorId, date);
  }

  startTravel(instructorId: string, sessionId: string) {
    return this.day.startTravel(instructorId, sessionId);
  }

  checkIn(...args: Parameters<SessionCheckInService['checkIn']>) {
    return this.checkIns.checkIn(...args);
  }

  checkOut(...args: Parameters<SessionCheckOutService['checkOut']>) {
    return this.checkOuts.checkOut(...args);
  }

  completeSession(
    ...args: Parameters<SessionCompletionService['completeSession']>
  ) {
    return this.completion.completeSession(...args);
  }

  saveNotes(instructorId: string, sessionId: string, notes: string) {
    return this.day.saveNotes(instructorId, sessionId, notes);
  }

  setDutyStatus(instructorId: string, onDuty: boolean) {
    return this.day.setDutyStatus(instructorId, onDuty);
  }
}

/** @deprecated Use the helpers in common/dates/calendar instead. */
export { calendarDayOf as startOfDay } from '../../common/dates/calendar';
