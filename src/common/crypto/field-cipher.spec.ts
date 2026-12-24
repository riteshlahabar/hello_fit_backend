import { randomBytes } from 'node:crypto';
import {
  decryptField,
  encryptedField,
  encryptField,
  isEncrypted,
  parseFieldKey,
} from './field-cipher';

const key = randomBytes(32);
const field = encryptedField.bankAccountNumber('trainer-1');
const number = '50100123456789';

/** Flips one bit of the stored value at a byte offset, prefix kept. */
function tamper(stored: string, at: number) {
  const prefix = 'enc:v1:';
  const raw = Buffer.from(stored.slice(prefix.length), 'base64');
  raw[at] ^= 1;
  return prefix + raw.toString('base64');
}

describe('field cipher', () => {
  it('gives the number back and hides it in between', () => {
    const stored = encryptField(key, number, field);

    expect(stored.startsWith('enc:v1:')).toBe(true);
    expect(stored).not.toContain(number);
    expect(isEncrypted(stored)).toBe(true);
    expect(isEncrypted(number)).toBe(false);
    expect(decryptField(key, stored, field)).toBe(number);
  });

  it('never stores the same number the same way twice', () => {
    expect(encryptField(key, number, field)).not.toBe(
      encryptField(key, number, field),
    );
  });

  it('refuses another key', () => {
    const stored = encryptField(key, number, field);
    expect(() => decryptField(randomBytes(32), stored, field)).toThrow();
  });

  it.each([
    ['iv', 0],
    ['auth tag', 12],
    ['ciphertext', 28],
  ])('refuses a changed %s', (_part, at) => {
    const stored = encryptField(key, number, field);
    expect(() => decryptField(key, tamper(stored, at), field)).toThrow();
  });

  it('refuses a value copied from another row or column', () => {
    const stored = encryptField(key, number, field);
    for (const other of [
      encryptedField.bankAccountNumber('trainer-2'),
      encryptedField.documentNumber('trainer-1'),
    ]) {
      expect(() => decryptField(key, stored, other)).toThrow();
    }
  });

  it('refuses a cut-off value and an unknown version', () => {
    expect(() => decryptField(key, 'enc:v1:AAAA', field)).toThrow('incomplete');
    expect(() => decryptField(key, 'enc:v2:AAAA', field)).toThrow('version');
  });

  it('takes only a 32-byte key and does not echo a bad one', () => {
    expect(parseFieldKey(key.toString('base64'))).toEqual(key);
    expect(() => parseFieldKey('c2hvcnQ=')).toThrow(
      /^(?!.*c2hvcnQ=).*32 bytes/,
    );
    expect(() => parseFieldKey('')).toThrow();
  });
});
