import { BadRequestException, Injectable } from '@nestjs/common';
import { InstructorRepository } from './instructor.repository';
import { InstructorProfileLookup } from './instructor-profile.lookup';
import { CompletionRepository } from './completion.repository';
import { InstructorServiceLocationRepository } from './instructor-service-location.repository';
import { assertExperienceOption } from './experience-option.rules';
import { ownProfileView } from './own-profile-view';
import { RulesSignatureService } from './rules/rules-signature.service';
import { pickProfileContactFields } from './profile-contact-fields';
import { assertPersonalRules } from './profile-personal.rules';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseCalendarDate } from '../../common/dates/calendar';
import type { UpdateInstructorProfileDto } from './dto/instructor.dto';

/**
 * The teacher's own profile, read and edited (spec 3.6). Applying and
 * submitting it for review is `InstructorService`.
 */
@Injectable()
export class InstructorProfileService {
  constructor(
    private readonly repo: InstructorRepository,
    private readonly completion: CompletionRepository,
    private readonly serviceLocations: InstructorServiceLocationRepository,
    private readonly lookup: InstructorProfileLookup,
    private readonly settings: SettingsService,
    private readonly signatures: RulesSignatureService,
  ) {}

  /** The caller's own application, with the checklist the app renders. */
  async getOwnProfile(userId: string) {
    const profile = await this.lookup.requireOwn(userId);
    const documents = await this.repo.listDocuments(profile.id);
    // `email` and `mobile` are User columns, and page 66 shows both. Flattened
    // rather than left as the nested relation, so the response stays one object
    // and no other User field rides along.
    const { user, ...rest } = profile as typeof profile & {
      user?: { email: string | null; mobile: string | null };
    };

    // Page 24's ring needs the two facts the profile row does not carry
    // (02-12-2026). Asked only here and on the dashboard — the admin panel's
    // own read leaves `extras` off and gets no completion block.
    const extras = await this.completion.completionExtras(profile.id);

    // How many service areas the provider has picked (03-12-2026). A count,
    // not the rows: page 18 reads the list from its own route, and what the
    // wizard's resume rule needs to know is only whether there is one — the
    // question `serviceLocality` used to answer before the areas became a
    // table of their own.
    const serviceAreaCount = await this.serviceLocations.countForInstructor(
      profile.id,
    );

    return {
      ...(await this.decorate(rest, documents, extras)),
      email: user?.email ?? null,
      mobile: user?.mobile ?? null,
      serviceAreaCount,
    };
  }

  async updateOwnProfile(userId: string, dto: UpdateInstructorProfileDto) {
    const profile = await this.lookup.requireOwn(userId);
    this.lookup.assertEditable(profile.onboardingStage);

    // Both halves of the home base or neither: a lone latitude would be scored
    // against longitude 0, which is in the Atlantic.
    const lat = dto.homeBaseLat ?? null;
    const lng = dto.homeBaseLng ?? null;
    if ((lat === null) !== (lng === null)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'homeBaseLat and homeBaseLng must be sent together',
      });
    }

    // The current-address pair and the emergency number (client, 01-12-2026),
    // judged on the state this write would leave behind.
    assertPersonalRules(profile, dto);
    assertExperienceOption(
      this.settings.get('experience'),
      dto.experienceOption,
    );

    const updated = await this.repo.updateProfile(profile.id, {
      ...(dto.name !== undefined && { name: dto.name }),
      ...(dto.gender !== undefined && { gender: dto.gender }),
      ...(dto.dob !== undefined && { dob: parseCalendarDate(dto.dob) }),
      ...(dto.bio !== undefined && { bio: dto.bio }),
      ...(dto.experienceYears !== undefined && {
        experienceYears: dto.experienceYears,
      }),
      ...(dto.experienceOption !== undefined && {
        experienceOption: dto.experienceOption,
      }),
      ...(dto.languages !== undefined && { languages: { set: dto.languages } }),
      ...(dto.specialisations !== undefined && {
        specialisations: { set: dto.specialisations },
      }),
      ...(dto.homeBaseLat !== undefined && { homeBaseLat: dto.homeBaseLat }),
      ...(dto.homeBaseLng !== undefined && { homeBaseLng: dto.homeBaseLng }),
      ...(dto.travelRadiusKm !== undefined && {
        travelRadiusKm: dto.travelRadiusKm,
      }),
      ...pickProfileContactFields(dto),
    });

    // `email` lives on User, which already owns a unique email column; the
    // profile has none and should not grow a second copy.
    if (dto.email !== undefined) {
      await this.repo.updateUserEmail(userId, dto.email);
    }

    const documents = await this.repo.listDocuments(profile.id);
    return this.decorate(updated, documents);
  }

  private decorate(
    profile: Parameters<typeof ownProfileView>[2],
    documents: Parameters<typeof ownProfileView>[3],
    extras?: Parameters<typeof ownProfileView>[4],
  ) {
    return ownProfileView(
      this.settings,
      this.signatures,
      profile,
      documents,
      extras,
    );
  }
}
