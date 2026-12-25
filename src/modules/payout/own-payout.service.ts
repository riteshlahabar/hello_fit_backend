import { Injectable, NotFoundException } from '@nestjs/common';
import { PayoutReadRepository } from './payout-read.repository';
import { ErrorCode } from '../../common/errors/error-codes';
import { statementFrom } from './payout-statement';

/** The teacher's own payouts and statements. */
@Injectable()
export class OwnPayoutService {
  constructor(private readonly repo: PayoutReadRepository) {}

  async listOwnPayouts(userId: string, page: number, limit: number) {
    const profile = await this.requireOwnProfile(userId);
    const [rows, total] = await this.repo.listPayoutsForInstructor(
      profile.id,
      (page - 1) * limit,
      limit,
    );
    return {
      rows,
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  /** The teacher's own statement — scoped by profile id, not by path param. */
  async getOwnPayout(userId: string, payoutId: string) {
    const profile = await this.requireOwnProfile(userId);
    const payout = await this.repo.findPayoutForInstructor(profile.id, payoutId);
    if (!payout) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Payout not found',
      });
    }
    return { ...payout, statement: statementFrom(payout) };
  }

  private async requireOwnProfile(userId: string) {
    const profile = await this.repo.findInstructorProfileByUserId(userId);
    if (!profile) {
      throw new NotFoundException({
        code: ErrorCode.NOT_AN_APPLICANT,
        message: 'No instructor profile on this account',
      });
    }
    return profile;
  }
}
