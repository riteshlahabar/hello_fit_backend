import { Injectable, NotFoundException } from '@nestjs/common';
import { PayoutReadRepository } from './payout-read.repository';
import { ErrorCode } from '../../common/errors/error-codes';

/** The payout an admin route names, or a 404. */
@Injectable()
export class PayoutLookupService {
  constructor(private readonly repo: PayoutReadRepository) {}

  async requirePayout(payoutId: string) {
    const payout = await this.repo.findPayoutById(payoutId);
    if (!payout) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Payout not found',
      });
    }
    return payout;
  }
}
