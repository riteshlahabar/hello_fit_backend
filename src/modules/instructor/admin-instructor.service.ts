import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AdminInstructorRepository } from './admin-instructor.repository';
import { InstructorRepository } from './instructor.repository';
import { InstructorProfileLookup } from './instructor-profile.lookup';
import { decorateProfile, documentView } from './instructor-view';
import { signedUrlFor } from './instructor-files';
import { InstructorBankService } from './instructor-bank.service';
import { InstructorServiceLocationRepository } from './instructor-service-location.repository';
import { AdminAvailabilityReadService } from '../availability/admin-availability.reader';
import { toServiceLocationView } from './service-location-view';
import { canApprove, allowedTransitions } from './onboarding';
import { policyForProfile } from './onboarding-policy';
import { adminExperienceOptions, adminExperienceView } from './experience-view';
import { SettingsService } from '../settings/settings.service';
import { STORAGE_PORT, type StoragePort } from '../storage/storage.port';
import { ErrorCode } from '../../common/errors/error-codes';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import type { ListInstructorsQueryDto } from './dto/admin-instructor.dto';

/**
 * The read side of teacher recruitment (spec 5.2): the applicant pipeline and
 * one applicant's full file.
 *
 * Decisions live next door — `AdminDocumentReviewService` verifies documents,
 * `AdminInstructorReviewService` moves stages and
 * `AdminInstructorManageService` edits and suspends. Split
 * that way because only the decision paths need the audit trail and the
 * notifier, and this one needs neither.
 */
@Injectable()
export class AdminInstructorService {
  constructor(
    private readonly repo: InstructorRepository,
    private readonly adminRepo: AdminInstructorRepository,
    private readonly lookup: InstructorProfileLookup,
    private readonly settings: SettingsService,
    private readonly serviceLocations: InstructorServiceLocationRepository,
    private readonly availability: AdminAvailabilityReadService,
    private readonly bank: InstructorBankService,
    private readonly encryption: FieldEncryptionService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async listForAdmin(query: ListInstructorsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const { rows, total } = await this.adminRepo.listProfiles({
      stage: query.stage,
      kycStatus: query.kycStatus,
      status: query.status,
      branchId: query.branchId,
      q: query.q,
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
      },
    };
  }

  /** Full applicant file: profile, documents and why approval is or isn't open. */
  async getForAdmin(instructorId: string) {
    const profile = await this.lookup.requireById(instructorId);
    const documents = await this.repo.listDocuments(profile.id);
    const policy = policyForProfile(this.settings, profile);

    return {
      ...decorateProfile(policy, profile, documents),
      // The review screen lists every document and asks for a signed URL per
      // row; `documentView` drops the private storage key.
      documents: documents.map((d) => documentView(d, this.encryption)),
      // The full account number, on this one permission-checked route only
      // (client, 24-12-2026) — never on the list above.
      bankAccount: await this.bank.getForInstructor(profile.id),
      approval: canApprove(policy, profile, documents),
      // The page-16 pick, its mandatory certificates and the commission it
      // suggests (client, 02-12-2026) -> state/pricing-rules.md.
      experienceOptions: adminExperienceOptions(
        this.settings.get('experience'),
      ),
      ...adminExperienceView(
        this.settings.get('experience'),
        profile.experienceOption,
      ),
      allowedStages: allowedTransitions(policy, profile.onboardingStage),
      upcomingSessions: await this.adminRepo.countUpcomingSessions(profile.id),
      // PDF 6.5: "review provider service information" and "manage permitted
      // service visibility". Unapproved offerings are included — reviewing
      // them is the point of the screen.
      offerings: await this.adminRepo.listOfferings(profile.id),
      // The areas the provider picked from the Google search on page 18
      // (03-12-2026). Replaces the single `serviceLocality` fact: that column
      // is no longer written, so ops would read "-" on every new trainer.
      // `searchable: false` is the row admin has not seeded a `ServiceArea`
      // for — which is admin's own cue to add it.
      serviceAreas: (
        await this.serviceLocations.listForInstructor(profile.id)
      ).map(toServiceLocationView),
      // The hours the provider set for themselves on page 67 (client,
      // 04-12-2026). Read-only here, current and upcoming ranges only, and
      // grouped by the same `toRangeViews` page 67 reads — so admin cannot be
      // shown a different schedule from the one the provider saved. An empty
      // list with `everPublished: false` is why a trainer nobody can book is
      // unbookable. -> state/open-points/availability.md
      availability: await this.availability.listForAdmin(profile.id),
    };
  }

  async getDocumentUrlForAdmin(instructorId: string, documentId: string) {
    const document = await this.repo.findDocument(instructorId, documentId);
    if (!document) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Document not found',
      });
    }
    return signedUrlFor(
      this.storage,
      this.settings.get('onboarding').signedUrlTtlMinutes,
      document.fileUrl,
    );
  }
}
