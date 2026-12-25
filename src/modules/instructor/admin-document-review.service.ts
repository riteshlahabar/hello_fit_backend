import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InstructorRepository } from './instructor.repository';
import { InstructorProfileLookup } from './instructor-profile.lookup';
import { documentView } from './instructor-view';
import { deriveKycStatus } from './onboarding';
import { policyForProfile } from './onboarding-policy';
import { AuditService } from '../audit/audit.service';
import { NotificationService } from '../notification/notification.service';
import { SettingsService } from '../settings/settings.service';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { AdminActor } from './instructor-actor';
import type { VerifyDocumentDto } from './dto/admin-instructor.dto';

/**
 * The reviewer's decision on one document. Audited with before/after and the
 * teacher notified, like the stage decision in `AdminInstructorReviewService`.
 */
@Injectable()
export class AdminDocumentReviewService {
  constructor(
    private readonly repo: InstructorRepository,
    private readonly lookup: InstructorProfileLookup,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly encryption: FieldEncryptionService,
  ) {}

  /**
   * Verify or reject one document. A rejection must carry a remark — the
   * teacher is told what to fix — and the profile's `kycStatus` is recomputed
   * from the resulting set rather than inferred from this one decision.
   */
  async verifyDocument(
    instructorId: string,
    documentId: string,
    dto: VerifyDocumentDto,
    actor: AdminActor,
  ) {
    const profile = await this.lookup.requireById(instructorId);
    const document = await this.repo.findDocument(profile.id, documentId);
    if (!document) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Document not found',
      });
    }

    if (dto.verifyStatus === 'REJECTED' && !dto.remarks) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'A remark is required when rejecting a document',
      });
    }

    const policy = policyForProfile(this.settings, profile);
    const documents = await this.repo.listDocuments(profile.id);
    const next = documents.map((d) =>
      d.id === documentId ? { ...d, verifyStatus: dto.verifyStatus } : d,
    );

    const adminUserId = actor.adminUserId;
    const updated = await this.repo.verifyDocument({
      documentId,
      instructorId: profile.id,
      verifyStatus: dto.verifyStatus,
      verifiedById: adminUserId,
      remarks: dto.remarks,
      kycStatus: deriveKycStatus(policy, next),
    });

    await this.audit.record({
      adminUserId,
      action: 'instructor.document_verified',
      entityType: 'Document',
      entityId: documentId,
      before: {
        verifyStatus: document.verifyStatus,
        remarks: document.remarks,
      },
      after: { verifyStatus: updated.verifyStatus, remarks: updated.remarks },
      reason: dto.remarks,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    // The remark is what makes the notification actionable.
    await this.notifications.emit(
      dto.verifyStatus === 'REJECTED'
        ? 'document.rejected'
        : 'document.verified',
      {
        instructor: { instructorId: profile.id },
        admin: true,
        data: {
          docType: String(updated.docType),
          remarks: dto.remarks ?? '',
        },
      },
    );

    return documentView(updated, this.encryption);
  }
}
