import { Module } from '@nestjs/common';
import { AdminDocumentReviewService } from './admin-document-review.service';
import { AdminInstructorController } from './admin-instructor.controller';
import { AdminInstructorDecisionsController } from './admin-instructor-decisions.controller';
import { AdminInstructorManageService } from './admin-instructor-manage.service';
import { AdminInstructorRepository } from './admin-instructor.repository';
import { AdminInstructorReviewService } from './admin-instructor-review.service';
import { AdminInstructorService } from './admin-instructor.service';
import { DocumentExpiryService } from './document-expiry.service';
import { InstructorBankController } from './instructor-bank.controller';
import { InstructorBankService } from './instructor-bank.service';
import { InstructorDocumentRepository } from './instructor-document.repository';
import { InstructorDocumentService } from './instructor-document.service';
import { InstructorOfferingService } from './instructor-offering.service';
import { InstructorOnboardingController } from './instructor-onboarding.controller';
import { ExperienceOptionsController } from './experience-options.controller';
import { InstructorProfileLookup } from './instructor-profile.lookup';
import { InstructorProfileService } from './instructor-profile.service';
import { CompletionRepository } from './completion.repository';
import { InstructorRepository } from './instructor.repository';
import { ProfileCompletionService } from './profile-completion.service';
import { InstructorService } from './instructor.service';
import { InstructorServiceLocationController } from './instructor-service-location.controller';
import { InstructorServiceLocationRepository } from './instructor-service-location.repository';
import { InstructorServiceLocationService } from './instructor-service-location.service';
import { GooglePlacesClient } from './places/google-places.client';
import { StubPlacesProvider } from './places/stub-places.provider';
import { PLACES_PROVIDER } from './places/places.provider';
import { AdminInstructorRulesController } from './rules/admin-instructor-rules.controller';
import { InstructorRulesController } from './rules/instructor-rules.controller';
import { RulesSignatureRepository } from './rules/rules-signature.repository';
import { RulesSignatureService } from './rules/rules-signature.service';
import { AvailabilityModule } from '../availability/availability.module';
import { AuditModule } from '../audit/audit.module';
import { NotificationModule } from '../notification/notification.module';
import { FieldEncryptionModule } from '../../common/crypto/field-encryption.module';
import { SettingsModule } from '../settings/settings.module';
import { StorageModule } from '../storage/storage.module';
import { ConfigService } from '@nestjs/config';
import type { Provider } from '@nestjs/common';

/**
 * Google Places only when a key is configured, the truthful stand-in when it
 * is not (the client supplies the key later, 03-12-2026). Same shape as the
 * payment and notification fallbacks — one binding, nothing above it changes.
 */
const PLACES_PROVIDER_BINDING: Provider = {
  provide: PLACES_PROVIDER,
  inject: [ConfigService],
  useFactory: (config: ConfigService) =>
    config.get<string>('GOOGLE_PLACES_API_KEY')
      ? new GooglePlacesClient(config)
      : new StubPlacesProvider(),
};

/**
 * Teacher onboarding, KYC and the verification pipeline (spec 3.6, 5.2).
 *
 * `InstructorService` was one 859-line file; it is now split by audience around
 * a shared `InstructorProfileLookup` and the pure `instructor-view.ts` — the
 * teacher's own application, profile and documents, and the admin sides.
 * Nothing outside this module injects any of them.
 */
@Module({
  imports: [
    FieldEncryptionModule,
    SettingsModule,
    StorageModule,
    AuditModule,
    NotificationModule,
    // For the admin Trainer View availability panel (04-12-2026). No cycle:
    // `AvailabilityModule` imports only `NotificationModule`.
    AvailabilityModule,
  ],
  controllers: [
    ExperienceOptionsController,
    InstructorOnboardingController,
    InstructorBankController,
    InstructorServiceLocationController,
    AdminInstructorController,
    AdminInstructorDecisionsController,
    InstructorRulesController,
    AdminInstructorRulesController,
  ],
  providers: [
    InstructorService,
    InstructorProfileService,
    InstructorDocumentService,
    InstructorOfferingService,
    AdminInstructorService,
    AdminInstructorReviewService,
    AdminDocumentReviewService,
    AdminInstructorManageService,
    InstructorProfileLookup,
    InstructorBankService,
    InstructorServiceLocationService,
    InstructorServiceLocationRepository,
    PLACES_PROVIDER_BINDING,
    InstructorRepository,
    AdminInstructorRepository,
    CompletionRepository,
    ProfileCompletionService,
    InstructorDocumentRepository,
    DocumentExpiryService,
    RulesSignatureService,
    RulesSignatureRepository,
  ],
  exports: [InstructorService, ProfileCompletionService],
})
export class InstructorModule {}
