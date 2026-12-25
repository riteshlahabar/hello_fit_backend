import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InstructorRepository } from './instructor.repository';
import { InstructorProfileLookup } from './instructor-profile.lookup';
import { canSubmitForReview, deriveKycStatus } from './onboarding';
import { policyForProfile } from './onboarding-policy';
import { ownProfileView } from './own-profile-view';
import { isRegistered } from './registration';
import { withSignature } from './rules/rules-signature.gate';
import { RulesSignatureService } from './rules/rules-signature.service';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { formatDateTimeOrNull } from '../../common/dates/format';
import type { ApplyAsInstructorDto } from './dto/instructor.dto';

/**
 * The teacher's own application, from applying to submitting (spec 3.6).
 *
 * This closes the Phase 1 gap that made the teacher side unusable: there was no
 * way to create an `InstructorProfile`, so `assignment`'s hard filter on
 * "active and KYC verified" was testing a flag nothing could ever set.
 *
 * Signup only ever grants `CUSTOMER` (`auth.verifyLoginOtp`), so applying is
 * what creates the profile and adds the `INSTRUCTOR` role — which is why
 * `apply` is reachable with a customer token and every other route here is not.
 *
 * The profile itself lives in `InstructorProfileService`, documents in
 * `InstructorDocumentService`, the admin side in the four `admin-*.service.ts`
 * files. All of them share `InstructorProfileLookup` and `instructor-view.ts`.
 */
@Injectable()
export class InstructorService {
  private readonly logger = new Logger(InstructorService.name);

  constructor(
    private readonly repo: InstructorRepository,
    private readonly lookup: InstructorProfileLookup,
    private readonly settings: SettingsService,
    private readonly signatures: RulesSignatureService,
  ) {}

  /**
   * Starts an application. One per account: a second call is a conflict rather
   * than a second profile, because `InstructorProfile.userId` is unique and the
   * duplicate would surface as a raw Prisma error.
   */
  async apply(userId: string, dto: ApplyAsInstructorDto) {
    // Registering in the trainer app now creates the profile row itself
    // (client, 27-11-2026), so finding one is no longer proof of a second
    // application. The stub it leaves has no name; anything named is a real
    // application and still conflicts.
    const existing = await this.repo.findProfileByUserId(userId);
    if (existing && existing.name !== '') {
      throw new ConflictException({
        code: ErrorCode.APPLICATION_EXISTS,
        message: 'An application already exists for this account',
      });
    }

    const profile = await this.repo.createApplication(userId, {
      name: dto.name,
      ...(dto.gender !== undefined && { gender: dto.gender }),
      ...(dto.experienceYears !== undefined && {
        experienceYears: dto.experienceYears,
      }),
    });

    this.logger.log(`Instructor application created profile=${profile.id}`);
    return this.decorate(profile, []);
  }

  /** One-time acceptance, required before an application can be submitted. */
  async acceptCodeOfConduct(userId: string) {
    const profile = await this.lookup.requireOwn(userId);
    // Hard rule 4: `dd-mm-yyyy HH:mm:ss` on the wire, never an ISO instant.
    if (profile.codeOfConductAt) {
      return { acceptedAt: formatDateTimeOrNull(profile.codeOfConductAt) };
    }
    const updated = await this.repo.updateProfile(profile.id, {
      codeOfConductAt: new Date(),
    });
    return { acceptedAt: formatDateTimeOrNull(updated.codeOfConductAt) };
  }

  /**
   * Submits the application for review. The gate is the pure calculator, so the
   * app can show the same checklist before the call and the reasons after it.
   */
  async submitForReview(userId: string) {
    const profile = await this.lookup.requireOwn(userId);

    if (profile.onboardingStage !== 'APPLIED') {
      throw new ConflictException({
        code: ErrorCode.ONBOARDING_STAGE_LOCKED,
        message: 'This application has already been submitted',
      });
    }

    const policy = policyForProfile(this.settings, profile);
    const documents = await this.repo.listDocuments(profile.id);
    const gate = withSignature(
      canSubmitForReview(policy, profile, documents),
      await this.signatures.settled(profile),
    );

    if (!gate.ok) {
      throw new BadRequestException({
        code: ErrorCode.ONBOARDING_INCOMPLETE,
        message: 'Your application is not complete yet',
        details: gate.reasons,
      });
    }

    // Registration finishes here, not at the OTP (client, 02-12-2026): the
    // gate above is what guarantees every required document is uploaded, so
    // this is the first moment the person is a registered trainer. Stamped
    // once — a re-submit after a reopened rejection keeps the original date.
    const updated = await this.repo.updateProfile(profile.id, {
      onboardingStage: 'DOCUMENTS_SUBMITTED',
      kycStatus: deriveKycStatus(policy, documents),
      ...(isRegistered(profile) ? {} : { registeredAt: new Date() }),
    });

    this.logger.log(`Registration completed instructor=${profile.id}`);
    return this.decorate(updated, documents);
  }

  private decorate(
    profile: Parameters<typeof ownProfileView>[2],
    documents: Parameters<typeof ownProfileView>[3],
  ) {
    return ownProfileView(this.settings, this.signatures, profile, documents);
  }
}
