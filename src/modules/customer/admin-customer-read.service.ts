import { Injectable, NotFoundException } from '@nestjs/common';
import { CustomerAddressRepository } from './customer-address.repository';
import { CustomerRepository } from './customer.repository';
import { ErrorCode } from '../../common/errors/error-codes';
import type { ListCustomersQueryDto } from './dto/admin-customer.dto';

/** The admin customer table, and the one customer file behind a row. */
@Injectable()
export class AdminCustomerReadService {
  constructor(
    private readonly repo: CustomerRepository,
    private readonly addresses: CustomerAddressRepository,
  ) {}

  async listForAdmin(query: ListCustomersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const { rows, total } = await this.repo.listProfiles({
      q: query.q,
      status: query.status,
      trustBand: query.trustBand,
      isBlocked: query.isBlocked,
      includeDeleted: query.includeDeleted,
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      rows,
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  /** The customer file: profile, account, addresses and the wallet balance. */
  async getForAdmin(customerId: string) {
    const profile = await this.requireProfileById(customerId);
    const wallet = await this.repo.walletBalance(profile.id);

    return {
      ...profile,
      addresses: await this.addresses.listAddresses(profile.id),
      wallet: wallet ?? { balance: 0, updatedAt: null },
    };
  }

  async requireProfileById(customerId: string) {
    const profile = await this.repo.findProfileById(customerId);
    // The read includes deleted rows; none of the writes may touch one, or a
    // status change would re-open an account whose mobile has been released.
    if (!profile || profile.deletedAt) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Customer not found',
      });
    }
    return profile;
  }
}
