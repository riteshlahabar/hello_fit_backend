import { Inject, Injectable } from '@nestjs/common';
import { PayoutEarningRepository } from './payout-earning.repository';
import { PayoutLookupService } from './payout-lookup.service';
import { PayoutReadRepository } from './payout-read.repository';
import { PAYOUT_GATEWAY, type PayoutGateway } from './gateway/payout-gateway';
import { parseCalendarDate } from '../../common/dates/calendar';
import { allowedPayoutTransitions } from './payout.calculator';
import { statementFrom } from './payout-statement';
import type { ListEarningsQueryDto, ListPayoutsQueryDto } from './dto/payout.dto';

/** What finance reads: the payout list, one payout, and the earnings ledger. */
@Injectable()
export class PayoutQueryService {
  constructor(
    private readonly repo: PayoutReadRepository,
    private readonly earnings: PayoutEarningRepository,
    private readonly lookup: PayoutLookupService,
    @Inject(PAYOUT_GATEWAY) private readonly gateway: PayoutGateway,
  ) {}

  async listPayouts(query: ListPayoutsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const { rows, total, totals } = await this.repo.listPayouts({
      instructorId: query.instructorId,
      status: query.status,
      cycleFrom: query.cycleFrom ? parseCalendarDate(query.cycleFrom) : undefined,
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      rows,
      meta: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
        totals: {
          gross: Number(totals.gross ?? 0),
          tds: Number(totals.tds ?? 0),
          net: Number(totals.net ?? 0),
        },
      },
    };
  }

  async getPayout(payoutId: string) {
    const payout = await this.lookup.requirePayout(payoutId);
    return {
      ...payout,
      statement: statementFrom(payout),
      allowedTransitions: allowedPayoutTransitions(payout.status),
      gatewayIsAutomated: this.gateway.isAutomated,
    };
  }

  async listEarnings(query: ListEarningsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const { rows, total } = await this.earnings.listEarnings({
      instructorId: query.instructorId,
      status: query.status,
      from: query.from ? parseCalendarDate(query.from) : undefined,
      to: query.to ? parseCalendarDate(query.to) : undefined,
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      rows,
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }
}
