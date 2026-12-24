import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { UpsertBankAccountDto } from './dto/instructor-bank.dto';
import { formatDateTime } from '../../common/dates/format';
import { encryptedField } from '../../common/crypto/field-cipher';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';

/** What the provider's own app and the admin panel are allowed to read back. */
export interface BankAccountView {
  payoutMethod: string;
  holderName: string | null;
  bankName: string | null;
  accountNumberMasked: string | null;
  /** In full: the provider's own, or an admin's who may open the provider. */
  accountNumber: string | null;
  /** Why there is no number to show, when the server cannot decrypt it. */
  accountNumberError?: string;
  ifsc: string | null;
  accountType: string | null;
  upiId: string | null;
  verified: boolean;
  /** `dd-mm-yyyy HH:mm:ss` — hard rule 4, `state/date-format.md`. */
  updatedAt: string;
}

/** The shape `view` reads — every column nullable, because only one side is set. */
interface BankAccountRow {
  instructorId: string;
  payoutMethod: string;
  holderName: string | null;
  bankName: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  accountType: string | null;
  upiId: string | null;
  verifiedAt: Date | null;
  updatedAt: Date;
}

/**
 * The provider's payout destination. Kept out of `InstructorService`, which is
 * already long, and separate because this is the one table holding an account
 * number: everything that touches it lives here. The number is encrypted in the
 * column and plain only in `BankAccountView` (client, 24-12-2026).
 */
@Injectable()
export class InstructorBankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: FieldEncryptionService,
  ) {}

  async getOwn(userId: string): Promise<BankAccountView | null> {
    return this.getForInstructor(await this.requireInstructorId(userId));
  }

  /** By id — for the admin detail route, which checks the permission. */
  async getForInstructor(
    instructorId: string,
  ): Promise<BankAccountView | null> {
    const row = await this.prisma.instructorBankAccount.findUnique({
      where: { instructorId },
    });
    return row ? this.view(row) : null;
  }

  /**
   * Replaces the account wholesale and drops any previous verification — a
   * changed destination must be re-checked before the next transfer.
   */
  async upsertOwn(
    userId: string,
    dto: UpsertBankAccountDto,
  ): Promise<BankAccountView> {
    const instructorId = await this.requireInstructorId(userId);
    const bank = dto.payoutMethod === 'BANK';

    // The side not chosen is nulled rather than left alone: switching to UPI
    // must not leave a stale account number that a payout could still find.
    const data = {
      payoutMethod: dto.payoutMethod,
      holderName: bank ? dto.holderName : null,
      bankName: bank ? dto.bankName : null,
      accountNumber: bank
        ? this.encryption.encrypt(
            dto.accountNumber,
            encryptedField.bankAccountNumber(instructorId),
          )
        : null,
      ifsc: bank ? dto.ifsc : null,
      accountType: bank ? (dto.accountType ?? 'SAVINGS') : null,
      upiId: bank ? null : dto.upiId,
      verifiedAt: null,
    };

    const row = await this.prisma.instructorBankAccount.upsert({
      where: { instructorId },
      create: { instructorId, ...data },
      update: data,
    });
    return this.view(row);
  }

  private async requireInstructorId(userId: string): Promise<string> {
    const profile = await this.prisma.instructorProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'No instructor profile for this account',
      });
    }
    return profile.id;
  }

  /** `accountNumberMasked` stays for the apps already installed. */
  private view(row: BankAccountRow): BankAccountView {
    const number = this.encryption.reveal(
      row.accountNumber,
      encryptedField.bankAccountNumber(row.instructorId),
    );

    return {
      payoutMethod: String(row.payoutMethod),
      holderName: row.holderName,
      bankName: row.bankName,
      accountNumberMasked: number.value
        ? `••••${number.value.slice(-4)}`
        : null,
      accountNumber: number.value,
      ...(number.error && { accountNumberError: number.error }),
      ifsc: row.ifsc,
      accountType: row.accountType === null ? null : String(row.accountType),
      upiId: row.upiId,
      verified: row.verifiedAt !== null,
      updatedAt: formatDateTime(row.updatedAt),
    };
  }
}
