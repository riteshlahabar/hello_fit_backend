import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM for a single database column (client, 24-12-2026: bank account
 * and identity document numbers are encrypted at rest).
 *
 * Pure functions, so the one-off script and `FieldEncryptionService` cannot
 * disagree about the format: `enc:v1:` + base64(iv | auth tag | ciphertext).
 * The version is there so a later format can sit beside this one.
 */
const PREFIX = 'enc:v1:';
const ANY_VERSION = /^enc:v\d+:/;
const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Which column of which record a value belongs to. Authenticated with the
 * ciphertext, so one trainer's number copied onto another trainer's row does
 * not decrypt.
 */
export const encryptedField = {
  bankAccountNumber: (instructorId: string) =>
    `instructor_bank_accounts.account_number:${instructorId}`,
  documentNumber: (documentId: string) => `documents.number:${documentId}`,
};

/** The 32-byte key from its base64 form. The message never echoes the value. */
export function parseFieldKey(base64: string): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== KEY_BYTES) {
    throw new Error('FIELD_ENCRYPTION_KEY must be 32 bytes, base64 encoded');
  }
  return key;
}

export function isEncrypted(value: string): boolean {
  return ANY_VERSION.test(value);
}

export function encryptField(key: Buffer, plain: string, field: string) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_BYTES,
  });
  cipher.setAAD(Buffer.from(field, 'utf8'));
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return (
    PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
  );
}

/** Throws when the key is wrong, the value was altered or the row is another. */
export function decryptField(key: Buffer, stored: string, field: string) {
  if (!stored.startsWith(PREFIX)) {
    throw new Error('Unknown encrypted value version');
  }
  const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
  if (raw.length < IV_BYTES + TAG_BYTES) {
    throw new Error('Encrypted value is incomplete');
  }
  const decipher = createDecipheriv(ALGORITHM, key, raw.subarray(0, IV_BYTES), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAAD(Buffer.from(field, 'utf8'));
  decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([
    decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString('utf8');
}
