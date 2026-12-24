import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { validateEnv } from '../../config/env.validation';
import { encryptedField } from './field-cipher';
import { FieldEncryptionService } from './field-encryption.service';

const field = encryptedField.documentNumber('doc-1');
const key = randomBytes(32).toString('base64');

const service = (configured?: string) =>
  new FieldEncryptionService({
    get: () => configured,
  } as unknown as ConfigService);

describe('FieldEncryptionService', () => {
  let errors: string[];

  beforeEach(() => {
    errors = [];
    Logger.overrideLogger({
      log: () => undefined,
      warn: () => undefined,
      error: (message: unknown) => errors.push(String(message)),
    });
  });

  it('reads both an encrypted number and an old plain one', () => {
    const s = service(key);
    const stored = s.encrypt('ABCDE1234F', field);

    expect(s.decrypt(stored, field)).toBe('ABCDE1234F');
    expect(s.decrypt('ABCDE1234F', field)).toBe('ABCDE1234F');
    expect(s.decrypt(null, field)).toBeNull();
    s.onModuleInit();
    expect(errors).toEqual([]);
  });

  it.each([undefined, ''])(
    'without a key (%p) refuses instead of storing plain',
    (none) => {
      const stored = service(key).encrypt('ABCDE1234F', field);
      const s = service(none);
      s.onModuleInit();

      expect(errors.join()).toContain('FIELD_ENCRYPTION_KEY is not set');
      expect(() => s.encrypt('ABCDE1234F', field)).toThrow('key is not set');
      expect(() => s.decrypt(stored, field)).toThrow('key is not set');
      expect(s.reveal(stored, field).value).toBeNull();
      expect(s.reveal('ABCDE1234F', field)).toEqual({
        value: 'ABCDE1234F',
        error: null,
      });
    },
  );

  it('with the wrong key gives a reason, never the ciphertext or the number', () => {
    const stored = service(key).encrypt('ABCDE1234F', field);
    const s = service(randomBytes(32).toString('base64'));
    const shown = s.reveal(stored, field);

    expect(shown.value).toBeNull();
    expect(shown.error).toContain('cannot be shown');
    expect(() => s.decrypt(stored, field)).toThrow('cannot be shown');
    for (const text of [shown.error, ...errors]) {
      expect(text).not.toContain('ABCDE1234F');
      expect(text).not.toContain(stored);
    }
  });
});

describe('FIELD_ENCRYPTION_KEY in the environment', () => {
  const env = {
    DATABASE_URL: 'postgresql://localhost/x',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
  };

  it('may be missing or empty, so the API still starts', () => {
    expect(() => validateEnv(env)).not.toThrow();
    expect(() =>
      validateEnv({ ...env, FIELD_ENCRYPTION_KEY: '' }),
    ).not.toThrow();
    expect(() =>
      validateEnv({ ...env, FIELD_ENCRYPTION_KEY: key }),
    ).not.toThrow();
  });

  it('stops the boot when it is not a 32-byte key, without printing it', () => {
    expect(() =>
      validateEnv({ ...env, FIELD_ENCRYPTION_KEY: 'too-short' }),
    ).toThrow(/^(?!.*too-short)[^]*FIELD_ENCRYPTION_KEY must be 32 bytes/);
  });
});
