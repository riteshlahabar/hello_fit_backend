import { Injectable } from '@nestjs/common';
import { AdminCustomerReadService } from './admin-customer-read.service';
import {
  AdminCustomerWriteService,
  type AdminActor,
} from './admin-customer-write.service';
import { CustomerAddressService } from './customer-address.service';
import { CustomerProfileService } from './customer-profile.service';
import type {
  CreateAddressDto,
  UpdateAddressDto,
  UpdateCustomerProfileDto,
} from './dto/customer.dto';
import type {
  AdminUpdateCustomerDto,
  BlockCustomerDto,
  ChangeCustomerStatusDto,
  ListCustomersQueryDto,
} from './dto/admin-customer.dto';

export type { AdminActor };

/**
 * Customer profile and address rules.
 *
 * This module closes the gap that made booking impossible: `booking.create`
 * resolves the caller's CustomerProfile and refuses without one, and the slot
 * grid and assignment both need a real Address row. Until now both had to be
 * inserted by hand.
 *
 * No rules here: each call goes to the one service that owns it.
 */
@Injectable()
export class CustomerService {
  constructor(
    private readonly profiles: CustomerProfileService,
    private readonly addresses: CustomerAddressService,
    private readonly adminReads: AdminCustomerReadService,
    private readonly adminWrites: AdminCustomerWriteService,
  ) {}

  // ----------------------------------------------------------------- profile

  getProfile(userId: string) {
    return this.profiles.getProfile(userId);
  }

  updateProfile(userId: string, dto: UpdateCustomerProfileDto) {
    return this.profiles.updateProfile(userId, dto);
  }

  // --------------------------------------------------------------- addresses

  listAddresses(userId: string) {
    return this.addresses.listAddresses(userId);
  }

  getAddress(userId: string, addressId: string) {
    return this.addresses.getAddress(userId, addressId);
  }

  createAddress(userId: string, dto: CreateAddressDto) {
    return this.addresses.createAddress(userId, dto);
  }

  updateAddress(userId: string, addressId: string, dto: UpdateAddressDto) {
    return this.addresses.updateAddress(userId, addressId, dto);
  }

  setDefaultAddress(userId: string, addressId: string) {
    return this.addresses.setDefaultAddress(userId, addressId);
  }

  deleteAddress(userId: string, addressId: string) {
    return this.addresses.deleteAddress(userId, addressId);
  }

  // ============================================================== admin side

  listForAdmin(query: ListCustomersQueryDto) {
    return this.adminReads.listForAdmin(query);
  }

  getForAdmin(customerId: string) {
    return this.adminReads.getForAdmin(customerId);
  }

  updateForAdmin(
    customerId: string,
    dto: AdminUpdateCustomerDto,
    actor: AdminActor,
  ) {
    return this.adminWrites.updateForAdmin(customerId, dto, actor);
  }

  changeStatusForAdmin(
    customerId: string,
    dto: ChangeCustomerStatusDto,
    actor: AdminActor,
  ) {
    return this.adminWrites.changeStatusForAdmin(customerId, dto, actor);
  }

  setBlockedForAdmin(
    customerId: string,
    dto: BlockCustomerDto,
    actor: AdminActor,
  ) {
    return this.adminWrites.setBlockedForAdmin(customerId, dto, actor);
  }
}
