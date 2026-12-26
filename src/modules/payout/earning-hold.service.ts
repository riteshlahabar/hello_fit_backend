import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PayoutEarningRepository } from './payout-earning.repository';
import { AuditService } from '../audit/audit.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { WithholdEarningDto } from './dto/payout.dto';
import type { AdminActor } from '../instructor/instructor-actor';

/** Holds one earning out of the batches, and lets it back in. */
@Injectable()
export class EarningHoldService {
  constructor(
    private readonly repo: PayoutEarningRepository,
    private readonly audit: AuditService,
  ) {}

  /**
   * Holds an earning out of every future batch — a disputed session, a quality
   * investigation, a double-booked slot. Refused once it is in a batch: the
   * batch is the thing to act on then, not the line inside it.
   */
  async withholdEarning(
    earningId: string,
    dto: WithholdEarningDto,
    actor: AdminActor,
  ) {
    const earning = await this.requireEarning(earningId);

    if (earning.payoutItem) {
      throw new ConflictException({
        code: ErrorCode.EARNING_ALREADY_BATCHED,
        message:
          'This earning is already in a payout. It can be held back only after that payout is deleted as a draft.',
      });
    }

    if (earning.status === 'PAID') {
      throw new ConflictException({
        code: ErrorCode.EARNING_NOT_ADJUSTABLE,
        message: 'A paid earning cannot be withheld',
      });
    }

    const updated = await this.repo.setEarningStatus(
      earningId,
      'WITHHELD',
      dto.reason,
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'earning.withheld',
      entityType: 'Earning',
      entityId: earningId,
      before: { status: earning.status, withheldReason: earning.withheldReason },
      after: { status: updated.status, withheldReason: updated.withheldReason },
      reason: dto.reason,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return updated;
  }

  /**
   * Releases a held earning. It returns to `PAYABLE` only when its dispute
   * window has already closed, otherwise back to `PENDING` so the cron
   * releases it at the right time — skipping that would pay a session whose
   * dispute window is still open.
   */
  async releaseEarning(earningId: string, actor: AdminActor) {
    const earning = await this.requireEarning(earningId);

    if (earning.status !== 'WITHHELD') {
      throw new ConflictException({
        code: ErrorCode.EARNING_NOT_ADJUSTABLE,
        message: `Only a withheld earning can be released; this one is ${earning.status}`,
      });
    }

    const windowClosed =
      !earning.payableFrom || earning.payableFrom.getTime() <= Date.now();

    const updated = await this.repo.setEarningStatus(
      earningId,
      windowClosed ? 'PAYABLE' : 'PENDING',
      null,
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'earning.released',
      entityType: 'Earning',
      entityId: earningId,
      before: { status: earning.status, withheldReason: earning.withheldReason },
      after: { status: updated.status },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return updated;
  }

  private async requireEarning(earningId: string) {
    const earning = await this.repo.findEarningById(earningId);
    if (!earning) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Earning not found',
      });
    }
    return earning;
  }
}
