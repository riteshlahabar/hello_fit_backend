import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode } from '../errors/error-codes';
import {
  decryptField,
  encryptField,
  isEncrypted,
  parseFieldKey,
} from './field-cipher';

/** A stored number made readable, or the reason it cannot be shown. */
export interface RevealedField {
  value: string | null;
  error: string | null;
}

const NOT_CONFIGURED =
  'This number cannot be saved or shown: the encryption key is not set on the server.';
const UNREADABLE =
  'This number cannot be shown: the encryption key on the server is wrong, or the stored value was changed.';

/**
 * The one owner of encrypting and decrypting a column.
 *
 * Reads accept both forms — a value without the `enc:v` prefix is an old plain
 * row and comes back as it is — so the deploy and the encryption script can run
 * in either order. Without a key the API still starts: plain rows keep working,
 * and anything that needs the key refuses with a message instead of storing a
 * plain number or returning ciphertext. Neither the key nor a number is logged.
 */
@Injectable()
export class FieldEncryptionService implements OnModuleInit {
  private readonly logger = new Logger(FieldEncryptionService.name);
  private readonly key: Buffer | null;

  constructor(config: ConfigService) {
    const configured = config.get<string>('FIELD_ENCRYPTION_KEY');
    this.key = configured ? parseFieldKey(configured) : null;
  }

  onModuleInit(): void {
    if (!this.key) {
      this.logger.error(
        'FIELD_ENCRYPTION_KEY is not set. Bank account and document numbers cannot be saved, and encrypted ones cannot be shown.',
      );
    }
  }

  /** `field` comes from `encryptedField`, which ties the value to its row. */
  encrypt(plain: string, field: string): string {
    if (!this.key) throw this.unavailable(NOT_CONFIGURED);
    return encryptField(this.key, plain, field);
  }

  /** The plain value, or a 503 — for a caller that cannot go on without it. */
  decrypt(stored: string | null, field: string): string | null {
    const { value, error } = this.reveal(stored, field);
    if (error) throw this.unavailable(error);
    return value;
  }

  /**
   * The plain value, or null with the reason. For a screen showing much more
   * than the number: a lost key must not take the whole trainer page with it.
   */
  reveal(stored: string | null | undefined, field: string): RevealedField {
    if (!stored || !isEncrypted(stored)) {
      return { value: stored ?? null, error: null };
    }
    if (!this.key) return { value: null, error: NOT_CONFIGURED };

    try {
      return { value: decryptField(this.key, stored, field), error: null };
    } catch {
      this.logger.error(`Could not decrypt ${field}`);
      return { value: null, error: UNREADABLE };
    }
  }

  private unavailable(message: string) {
    return new ServiceUnavailableException({
      code: ErrorCode.FIELD_ENCRYPTION_UNAVAILABLE,
      message,
    });
  }
}
