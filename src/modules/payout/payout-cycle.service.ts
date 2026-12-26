import { BadRequestException, Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseCalendarDate, todayCalendar } from '../../common/dates/calendar';
import { currentPayoutCycle, type PayoutRun } from './payout.calculator';
import type { GeneratePayoutsDto } from './dto/payout.dto';

/** Which range of dates a generation run pays. */
@Injectable()
export class PayoutCycleService {
  constructor(private readonly settings: SettingsService) {}

  /**
   * Explicit dates win, and only the sessions between them count. Otherwise it
   * is the cycle that most recently closed, plus everything older that is still
   * unpaid: a session whose dispute window was open when its own week was paid,
   * a total that was under the minimum, a draft that was deleted. Both
   * halves are parsed as calendar days — a payout cycle is a range of dates,
   * not of instants, and `new Date('2026-11-02')` would shift a day in any
   * UTC+ timezone.
   */
  resolveRun(dto: GeneratePayoutsDto): PayoutRun {
    if (dto.cycleFrom && dto.cycleTo) {
      const from = parseCalendarDate(dto.cycleFrom);
      const to = parseCalendarDate(dto.cycleTo);
      if (from.getTime() > to.getTime()) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'cycleFrom must not be after cycleTo',
        });
      }
      return { cycle: { from, to }, sessionsFrom: from };
    }

    if (dto.cycleFrom || dto.cycleTo) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Send both cycleFrom and cycleTo, or neither',
      });
    }

    return {
      cycle: currentPayoutCycle(this.settings.get('payout'), todayCalendar()),
      sessionsFrom: null,
    };
  }
}
