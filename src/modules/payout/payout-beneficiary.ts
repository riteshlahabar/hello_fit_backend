import { encryptedField } from '../../common/crypto/field-cipher';
import type { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import type { PayoutTransferRequest } from './gateway/payout-gateway';

/**
 * Who the rail pays. The number is decrypted here and nowhere else in this
 * module, and never logged. A number that cannot be decrypted refuses the
 * transfer (503) rather than starting one without an account.
 */
export function payoutBeneficiary(
  name: string,
  bankDocument: { id: string; number: string | null },
  encryption: Pick<FieldEncryptionService, 'decrypt'>,
): PayoutTransferRequest['beneficiary'] {
  const number = encryption.decrypt(
    bankDocument.number,
    encryptedField.documentNumber(bankDocument.id),
  );
  return { name, accountNumber: number ?? undefined };
}
