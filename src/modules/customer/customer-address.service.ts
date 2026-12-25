import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerAddressRepository } from './customer-address.repository';
import { CustomerProfileService } from './customer-profile.service';
import { CustomerSessionRepository } from './customer-session.repository';
import { SettingsService } from '../settings/settings.service';
import { ServiceabilityService } from '../serviceability/serviceability.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { addressGeoUpdate, resolveAddressGeo } from './address-geo';
import type { CreateAddressDto, UpdateAddressDto } from './dto/customer.dto';

/** The signed-in customer's saved addresses. */
@Injectable()
export class CustomerAddressService {
  constructor(
    private readonly profiles: CustomerProfileService,
    private readonly repo: CustomerAddressRepository,
    private readonly sessions: CustomerSessionRepository,
    private readonly settings: SettingsService,
    private readonly serviceability: ServiceabilityService,
  ) {}

  async listAddresses(userId: string) {
    const profile = await this.profiles.getProfile(userId);
    return this.repo.listAddresses(profile.id);
  }

  async getAddress(userId: string, addressId: string) {
    const profile = await this.profiles.getProfile(userId);
    const address = await this.repo.findAddress(profile.id, addressId);
    if (!address) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Address not found',
      });
    }
    return address;
  }

  async createAddress(userId: string, dto: CreateAddressDto) {
    const profile = await this.profiles.getProfile(userId);

    const { maxAddresses } = this.settings.all().customer;
    const count = await this.repo.countAddresses(profile.id);
    if (count >= maxAddresses) {
      throw new BadRequestException({
        code: ErrorCode.ADDRESS_LIMIT_REACHED,
        message: `You can save up to ${maxAddresses} addresses. Delete one first.`,
      });
    }

    await this.assertCityAndArea(dto.cityId, dto.areaId);

    // The first address is always the default — otherwise a customer could own
    // addresses with no default and the booking screen would have nothing to
    // preselect.
    const makeDefault = count === 0 || dto.isDefault === true;

    const resolved = await resolveAddressGeo(
      this.serviceability,
      dto.pincode,
      dto.areaId,
      dto.cityId,
    );

    return this.repo.createAddress(
      profile.id,
      {
        label: dto.label,
        line1: dto.line1,
        line2: dto.line2 ?? null,
        landmark: dto.landmark ?? null,
        cityId: resolved.cityId,
        areaId: resolved.areaId,
        pincode: dto.pincode,
        lat: dto.lat ?? null,
        lng: dto.lng ?? null,
        accessNotes: dto.accessNotes ?? null,
      },
      makeDefault,
    );
  }

  async updateAddress(userId: string, addressId: string, dto: UpdateAddressDto) {
    const address = await this.getAddress(userId, addressId);
    await this.assertCityAndArea(dto.cityId, dto.areaId);

    return this.repo.updateAddress(address.id, {
      ...(dto.label !== undefined && { label: dto.label }),
      ...(dto.line1 !== undefined && { line1: dto.line1 }),
      ...(dto.line2 !== undefined && { line2: dto.line2 }),
      ...(dto.landmark !== undefined && { landmark: dto.landmark }),
      ...(dto.pincode !== undefined && { pincode: dto.pincode }),
      ...(dto.lat !== undefined && { lat: dto.lat }),
      ...(dto.lng !== undefined && { lng: dto.lng }),
      ...(dto.accessNotes !== undefined && { accessNotes: dto.accessNotes }),
      ...(await addressGeoUpdate(this.serviceability, address, dto)),
    });
  }

  async setDefaultAddress(userId: string, addressId: string) {
    const profile = await this.profiles.getProfile(userId);
    const address = await this.repo.findAddress(profile.id, addressId);
    if (!address) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Address not found',
      });
    }
    return this.repo.setDefaultAddress(profile.id, address.id);
  }

  /**
   * Soft delete. Refused while a session is still scheduled there — the
   * BookingSession FK is `onDelete: Restrict` for the same reason, and a
   * teacher en route needs the address to still resolve.
   */
  async deleteAddress(userId: string, addressId: string) {
    const profile = await this.profiles.getProfile(userId);
    const address = await this.repo.findAddress(profile.id, addressId);
    if (!address) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Address not found',
      });
    }

    const upcoming = await this.sessions.countUpcomingSessionsAtAddress(
      address.id,
    );
    if (upcoming > 0) {
      throw new ConflictException({
        code: ErrorCode.ADDRESS_IN_USE,
        message:
          upcoming === 1
            ? 'A session is still scheduled at this address. Cancel or reschedule it first.'
            : `${upcoming} sessions are still scheduled at this address. Cancel or reschedule them first.`,
      });
    }

    await this.repo.softDeleteAddress(profile.id, address.id, address.isDefault);
  }

  /** Both are optional FKs; when supplied they must exist and agree. */
  private async assertCityAndArea(cityId?: string, areaId?: string) {
    if (cityId) {
      const city = await this.repo.cityExists(cityId);
      if (!city) {
        throw new BadRequestException({
          code: ErrorCode.FOREIGN_KEY_VIOLATION,
          message: 'Unknown city',
        });
      }
    }

    if (areaId) {
      const area = await this.repo.areaExists(areaId);
      if (!area) {
        throw new BadRequestException({
          code: ErrorCode.FOREIGN_KEY_VIOLATION,
          message: 'Unknown service area',
        });
      }
      if (cityId && area.cityId !== cityId) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'That area is not in the selected city',
        });
      }
    }
  }
}
