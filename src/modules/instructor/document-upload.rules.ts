import { BadRequestException, ConflictException } from '@nestjs/common';
import { assertPhotoMimeType, isProfilePhoto } from './profile-photo';
import { ErrorCode } from '../../common/errors/error-codes';
import type { UploadedFileLike } from './instructor-actor';
import type { OnboardingPolicy } from '../settings/settings.defaults';
import type { VerifyStatus } from '../../generated/prisma/enums';
import type { DocumentType } from '../../generated/prisma/enums';

/**
 * Everything that can refuse an upload, in the order it must be checked.
 *
 * Order matters: size and mime type are settled **before** the bytes are
 * written, so a rejected upload leaves nothing behind in the bucket. Split out
 * of `instructor.service.ts` so the write path reads as four lines of storage
 * work rather than thirty of guard clauses.
 */
/**
 * May a provider hold more than one document of this type? Certifications
 * only (client, 01-12-2026) — the list is policy, never a constant here.
 */
export function isMultiUpload(
  policy: OnboardingPolicy,
  docType: DocumentType,
): boolean {
  return policy.multiUploadDocuments.includes(String(docType));
}

export function assertUploadable(
  policy: OnboardingPolicy,
  docType: DocumentType,
  file: UploadedFileLike | undefined,
  /**
   * The document this upload would replace, or `undefined` for a multi-upload
   * type — an append replaces nothing, so the verified-lock below cannot
   * apply to it.
   */
  current: { verifyStatus: VerifyStatus } | undefined,
  /** How many of this type are already on file, for the multi-upload cap. */
  heldOfType = 0,
): asserts file is UploadedFileLike {
  if (!file) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'A file is required',
    });
  }

  if (file.size > policy.maxFileSizeMb * 1024 * 1024) {
    throw new BadRequestException({
      code: ErrorCode.DOCUMENT_TOO_LARGE,
      message: `File must be ${policy.maxFileSizeMb} MB or smaller`,
    });
  }

  if (!policy.allowedMimeTypes.includes(file.mimetype)) {
    throw new BadRequestException({
      code: ErrorCode.DOCUMENT_TYPE_NOT_ALLOWED,
      message: `Allowed file types: ${policy.allowedMimeTypes.join(', ')}`,
    });
  }

  // Narrower than the policy: a PDF is a fine certificate and a useless
  // profile photo, and the search card cannot render one.
  assertPhotoMimeType(docType, file.mimetype);

  // A verified document is evidence; replacing it silently would let someone
  // swap a clean police verification for a different scan after approval.
  // The profile photo is not evidence: a trainer may change it any time, and
  // the new one waits as PENDING for admin (client, 15-12-2026).
  if (current?.verifyStatus === 'VERIFIED' && !isProfilePhoto(docType)) {
    throw new ConflictException({
      code: ErrorCode.DOCUMENT_LOCKED,
      message: 'This document is already verified. Ask support to replace it.',
    });
  }

  // Multi-upload types grow instead of replacing, so they need a ceiling the
  // single types get for free.
  if (
    isMultiUpload(policy, docType) &&
    heldOfType >= policy.maxDocumentsPerType
  ) {
    throw new ConflictException({
      code: ErrorCode.VALIDATION_FAILED,
      message: `You can upload up to ${policy.maxDocumentsPerType} of these. Remove one first.`,
    });
  }
}
