import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { InstructorProfileLookup } from './instructor-profile.lookup';
import { InstructorServiceLocationRepository } from './instructor-service-location.repository';
import {
  PLACES_PROVIDER,
  type PlaceSuggestion,
  type PlacesProvider,
} from './places/places.provider';
import {
  toServiceLocationView,
  type ServiceLocationView,
} from './service-location-view';
import type { AddServiceLocationDto } from './dto/instructor-service-location.dto';

/**
 * How many areas one provider may serve. Not a policy slab — it is a guard on
 * a list the provider types, the same shape as `ADDRESS_LIMIT_REACHED` on the
 * customer side. If the client ever wants it tunable it moves to
 * `settings.defaults.ts` (`state/domain-rules.md`).
 */
const MAX_LOCATIONS = 15;

/**
 * The provider's own service areas — trainer app page 18, the Google Places
 * search that replaced the typed Area / City / PIN boxes (client, 03-12-2026).
 *
 * Every route resolves the profile from the token, like the rest of
 * `/app/instructor/*`: no instructor id is ever accepted from a path or a
 * payload, so one provider cannot edit another's areas.
 */
@Injectable()
export class InstructorServiceLocationService {
  constructor(
    private readonly lookup: InstructorProfileLookup,
    private readonly repo: InstructorServiceLocationRepository,
    @Inject(PLACES_PROVIDER) private readonly places: PlacesProvider,
  ) {}

  /** True when a key is configured — the app shows a notice when it is not. */
  get searchConfigured(): boolean {
    return this.places.configured;
  }

  suggest(query: string, sessionToken?: string): Promise<PlaceSuggestion[]> {
    return this.places.suggest(query.trim(), sessionToken);
  }

  async listOwn(userId: string): Promise<ServiceLocationView[]> {
    const profile = await this.lookup.requireOwn(userId);
    const rows = await this.repo.listForInstructor(profile.id);
    return rows.map(toServiceLocationView);
  }

  /**
   * Saves the area the provider tapped.
   *
   * The payload carries only a `placeId`; the address, the components and the
   * coordinate are re-read from Google here. The first area saved becomes the
   * base automatically — the travel radius has to be measured from something,
   * and asking on the first pick would be a dialog nobody needs.
   */
  async addOwn(
    userId: string,
    dto: AddServiceLocationDto,
  ): Promise<ServiceLocationView> {
    const profile = await this.lookup.requireOwn(userId);
    this.lookup.assertEditable(profile.onboardingStage);

    const detail = await this.places.detail(dto.placeId, dto.sessionToken);
    if (!detail) {
      throw new BadRequestException({
        code: ErrorCode.PLACES_UNAVAILABLE,
        message: this.places.configured
          ? 'That address could not be confirmed. Search and pick it again.'
          : 'Address search is not configured yet. Contact support.',
      });
    }

    const existing = await this.repo.countForInstructor(profile.id);
    const known = await this.repo.listForInstructor(profile.id);
    const alreadyHere = known.some((row) => row.placeId === detail.placeId);

    if (!alreadyHere && existing >= MAX_LOCATIONS) {
      throw new ConflictException({
        code: ErrorCode.SERVICE_LOCATION_LIMIT_REACHED,
        message: `You can serve up to ${MAX_LOCATIONS} areas. Remove one first.`,
      });
    }

    const areaId = await this.repo.findMasterAreaId(detail.pincode, detail.area);
    const isBase = existing === 0;

    const row = await this.repo.upsertByPlace(profile.id, detail.placeId, {
      instructorId: profile.id,
      placeId: detail.placeId,
      formattedAddress: detail.formattedAddress,
      area: detail.area,
      city: detail.city,
      state: detail.state,
      pincode: detail.pincode,
      lat: detail.lat,
      lng: detail.lng,
      areaId,
      isBase,
      preferenceOrder: existing,
    });

    // Mirrored only for the base, which is what distance ranking reads.
    if (isBase) {
      await this.repo.setBase(profile.id, row.id, detail.lat, detail.lng);
    }

    return toServiceLocationView({ ...row, isBase });
  }

  /** Moves the `BASE` pill, and with it the point the radius is measured from. */
  async setBase(userId: string, id: string): Promise<ServiceLocationView[]> {
    const profile = await this.lookup.requireOwn(userId);
    this.lookup.assertEditable(profile.onboardingStage);

    const row = await this.requireOwnRow(profile.id, id);
    await this.repo.setBase(profile.id, row.id, row.lat, row.lng);
    return this.listOwn(userId);
  }

  /**
   * Removes one area.
   *
   * Refuses the last one: at least one service area is compulsory on page 18,
   * and an empty list would leave the provider unmatchable with no sign of
   * why. Removing the base promotes the next row rather than leaving the
   * profile with a coordinate that no longer belongs to any area.
   */
  async removeOwn(userId: string, id: string): Promise<ServiceLocationView[]> {
    const profile = await this.lookup.requireOwn(userId);
    this.lookup.assertEditable(profile.onboardingStage);

    const row = await this.requireOwnRow(profile.id, id);
    const total = await this.repo.countForInstructor(profile.id);

    if (total <= 1) {
      throw new ConflictException({
        code: ErrorCode.SERVICE_LOCATION_LAST_ONE,
        message:
          'You must serve at least one area. Add another one before removing this.',
      });
    }

    const successor = row.isBase
      ? await this.repo.findSuccessor(profile.id, row.id)
      : null;

    await this.repo.softDelete(row.id);

    if (successor) {
      await this.repo.setBase(
        profile.id,
        successor.id,
        successor.lat,
        successor.lng,
      );
    }

    return this.listOwn(userId);
  }

  private async requireOwnRow(instructorId: string, id: string) {
    const row = await this.repo.findOwn(instructorId, id);
    if (!row) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Service area not found',
      });
    }
    return row;
  }
}
