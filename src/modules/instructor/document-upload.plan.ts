import { randomUUID } from 'node:crypto';
import { isMultiUpload } from './document-upload.rules';
import { deriveKycStatus, type DocumentLike } from './onboarding';
import { parseCalendarDate } from '../../common/dates/calendar';
import { encryptedField } from '../../common/crypto/field-cipher';
import type { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import type { OnboardingPolicy } from '../settings/settings.defaults';
import type { DocumentType } from '../../generated/prisma/enums';
import type { UploadDocumentDto } from './dto/instructor-document.dto';

/**
 * Everything an upload decides **before** it writes, as pure functions.
 *
 * Split out of `InstructorDocumentService` on 01-12-2026, when certifications
 * became multi-upload and the service passed 200 lines. The service now reads
 * as: check, store the bytes, write. The arithmetic — which documents this
 * write will leave behind, and therefore what `kycStatus` becomes — is here,
 * where it can be reasoned about without a bucket or a database.
 */

/** The documents of this type already on file, and whether this write appends. */
export function classifyUpload(
  policy: OnboardingPolicy,
  docType: DocumentType,
  existing: DocumentLike[],
) {
  const sameType = existing.filter((d) => d.docType === docType);
  return {
    sameType,
    append: isMultiUpload(policy, docType),
    /**
     * The document a replace would supersede, or `undefined` for an append —
     * an append replaces nothing, so the verified-lock must not read it. A
     * trainer with one verified certificate is exactly who adds a second.
     */
    superseded: isMultiUpload(policy, docType) ? undefined : sameType[0],
  };
}

/**
 * The `kycStatus` this write produces, derived from the document set it will
 * leave behind — so the flag assignment filters on can never disagree with
 * the documents behind it.
 *
 * The new upload counts as `PENDING`: present for submission, unverified for
 * approval. An append keeps the documents of this type already on file; a
 * replace drops them, because that write soft-deletes them in the same
 * transaction.
 */
export function kycStatusAfterUpload(
  policy: OnboardingPolicy,
  docType: DocumentType,
  existing: DocumentLike[],
  append: boolean,
  expiryDate: Date | null,
) {
  const next: DocumentLike[] = [
    ...(append ? existing : existing.filter((d) => d.docType !== docType)),
    { docType, verifyStatus: 'PENDING', expiryDate },
  ];
  return deriveKycStatus(policy, next);
}

/**
 * The new row's id and its number, encrypted. The id is made here rather than by
 * the database because the encrypted number is tied to it.
 */
export function identifyDocument(
  dto: UploadDocumentDto,
  encryption: Pick<FieldEncryptionService, 'encrypt'>,
) {
  const id = randomUUID();
  return {
    id,
    ...(dto.number && {
      number: encryption.encrypt(dto.number, encryptedField.documentNumber(id)),
    }),
  };
}

/** The document row to create, with only the metadata the caller sent. */
export function documentCreateData(
  dto: UploadDocumentDto,
  identity: ReturnType<typeof identifyDocument>,
  storageKey: string,
  expiryDate: Date | null,
) {
  return {
    ...identity,
    docType: dto.docType,
    fileUrl: storageKey,
    verifyStatus: 'PENDING' as const,
    ...(dto.issueDate !== undefined && {
      issueDate: parseCalendarDate(dto.issueDate),
    }),
    ...(dto.expiryDate !== undefined && { expiryDate }),
  };
}
