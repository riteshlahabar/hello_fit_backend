import { BadRequestException, Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseCalendarDate, todayCalendar } from '../../common/dates/calendar';
import { currentPayoutCycle, type PayoutCycle } from './payout.calculator';
import type { GeneratePayoutsDto } from './dto/payout.dto';

/** Which range of dates a generation run pays. */
@Injectable()
export class PayoutCycleService {
  constructor(private readonly settings: SettingsService) {}

  /**
   * Explicit dates win; otherwise the cycle that most recently closed. Both
   * halves are parsed as calendar days — a payout cycle is a range of dates,
   * not of instants, and `new Date('2026-11-02')` would shift a day in any
   * UTC+ timezone.
   */
  resolveCycle(dto: GeneratePayoutsDto): PayoutCycle {
    if (dto.cycleFrom && dto.cycleTo) {
      const from = parseCalendarDate(dto.cycleFrom);
      const to = parseCalendarDate(dto.cycleTo);
      if (from.getTime() > to.getTime()) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'cycleFrom must not be after cycleTo',
        });
      }
      return { from, to };
    }

    if (dto.cycleFrom || dto.cycleTo) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Send both cycleFrom and cycleTo, or neither',
      });
    }

    return currentPayoutCycle(this.settings.get('payout'), todayCalendar());
  }
}
