import type { DocumentLike } from './onboarding';
import { encryptedField } from '../../common/crypto/field-cipher';
import type { FieldEncryptionService } from '../../common/crypto/field-encryption.service';

/** A document row as it comes back from Prisma. */
export interface DocumentForView extends DocumentLike {
  id: string;
  /** As stored: encrypted, or plain on a row older than 24-12-2026. */
  number?: string | null;
  fileUrl?: string;
  issueDate?: Date | null;
  verifiedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type NumberReader = Pick<FieldEncryptionService, 'reveal'>;

/**
 * The document number in full, for the trainer it belongs to and an admin who
 * may open that trainer (client, 24-12-2026). Never the stored ciphertext: when
 * it cannot be decrypted the number is null and `numberError` says why.
 */
export function documentNumberView(
  document: DocumentForView,
  encryption: NumberReader,
) {
  const { value, error } = encryption.reveal(
    document.number,
    encryptedField.documentNumber(document.id),
  );
  return { number: value, ...(error && { numberError: error }) };
}
