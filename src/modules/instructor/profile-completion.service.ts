import { Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { CompletionRepository } from './completion.repository';
import { missingDocuments } from './onboarding';
import { policyForProfile } from './onboarding-policy';
import {
  profileCompletion,
  type ProfileCompletion,
} from './profile-completion';

/**
 * Page 24's progress ring, for callers that hold only an instructor id.
 *
 * `decorateProfile` already builds the same block when it is handed the two
 * extras, because the trainer's profile read has the row and the documents in
 * hand anyway. The trainer **dashboard** does not: it knows the id and nothing
 * else about the profile. Both end at the one pure `profileCompletion`, which
 * is the point — the ring on Home and the checklist on the profile must never
 * disagree about what is still missing.
 *
 * Exported from `InstructorModule` so `TrainerAppModule` can inject it without
 * copying the query or the rules.
 */
@Injectable()
export class ProfileCompletionService {
  constructor(
    private readonly repo: CompletionRepository,
    private readonly settings: SettingsService,
  ) {}

  /** Null when the profile has gone — the caller then omits the ring. */
  async forInstructor(instructorId: string): Promise<ProfileCompletion | null> {
    const [profile, documents, extras] = await Promise.all([
      this.repo.profileForCompletion(instructorId),
      this.repo.documentTypes(instructorId),
      this.repo.completionExtras(instructorId),
    ]);

    if (!profile) return null;

    return profileCompletion({
      ...profile,
      missingDocuments: missingDocuments(
        policyForProfile(this.settings, profile),
        documents,
      ),
      hasBankAccount: extras.hasBankAccount,
      hasAvailabilityRange: extras.hasAvailabilityRange,
    });
  }
}
