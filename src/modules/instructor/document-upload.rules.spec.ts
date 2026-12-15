import { ConflictException } from '@nestjs/common';
import { assertUploadable } from './document-upload.rules';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import type { DocumentType } from '../../generated/prisma/enums';

const policy = DEFAULT_SETTINGS.onboarding;
const file = {
  buffer: Buffer.from('x'),
  mimetype: 'image/png',
  size: 1,
  originalname: 'x.png',
};
const verified = { verifyStatus: 'VERIFIED' as const };

const upload = (docType: string) => () =>
  assertUploadable(policy, docType as DocumentType, file, verified, 1);

/**
 * The verified-lock guards evidence. A face is not evidence, so a trainer may
 * change it after approval (client, 15-12-2026); nothing else loosens.
 */
describe('replacing a verified document', () => {
  it('is allowed for the profile photo', () => {
    expect(upload('PHOTO')).not.toThrow();
  });

  it.each(['PAN', 'ID_PROOF', 'BANK_DETAILS', 'POLICE_VERIFICATION'])(
    'is still refused for %s',
    (docType) => {
      expect(upload(docType)).toThrow(ConflictException);
    },
  );
});
