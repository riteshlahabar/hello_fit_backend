import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { payoutBeneficiary } from './payout-beneficiary';
import { encryptedField } from '../../common/crypto/field-cipher';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';

const encryption = () => {
  const key = randomBytes(32).toString('base64');
  return new FieldEncryptionService({
    get: () => key,
  } as unknown as ConfigService);
};

describe('payoutBeneficiary', () => {
  const service = encryption();
  const number = service.encrypt(
    '50100123456789',
    encryptedField.documentNumber('doc-1'),
  );

  it('hands the rail the plain number, from an encrypted or an old row', () => {
    const expected = { name: 'Asha', accountNumber: '50100123456789' };

    expect(payoutBeneficiary('Asha', { id: 'doc-1', number }, service)).toEqual(
      expected,
    );
    expect(
      payoutBeneficiary(
        'Asha',
        { id: 'doc-1', number: '50100123456789' },
        service,
      ),
    ).toEqual(expected);
  });

  it('keeps working for a bank document with no number', () => {
    const paid = payoutBeneficiary(
      'Asha',
      { id: 'doc-1', number: null },
      service,
    );
    expect(paid).toEqual({ name: 'Asha', accountNumber: undefined });
  });

  it('refuses a transfer it cannot address', () => {
    expect(() =>
      payoutBeneficiary('Asha', { id: 'doc-1', number }, encryption()),
    ).toThrow('cannot be shown');
  });
});
