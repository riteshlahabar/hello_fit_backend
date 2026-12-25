import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerRepository } from './customer.repository';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseCalendarDate } from '../../common/dates/calendar';
import { isValidReferralCode, normaliseReferralCode } from './referral';
import type { UpdateCustomerProfileDto } from './dto/customer.dto';

/** The signed-in customer's own profile: the read and the edit. */
@Injectable()
export class CustomerProfileService {
  constructor(private readonly repo: CustomerRepository) {}

  /**
   * The profile row is created by `auth.verifyLoginOtp` on first login, with an
   * empty name — so it effectively always exists and this does not 404 in
   * practice. `isComplete` is what the app should gate on: a blank name means
   * the person signed up but never finished the form.
   */
  async getProfile(userId: string) {
    const profile = await this.repo.findProfileByUserId(userId);
    if (!profile) {
      // Only reachable if the profile was soft-deleted out from under the user.
      throw new NotFoundException({
        code: ErrorCode.PROFILE_REQUIRED,
        message: 'Complete your profile to continue',
      });
    }
    return { ...profile, isComplete: profile.name.trim().length > 0 };
  }

  /**
   * Completes or edits the profile. There is no create endpoint: signup already
   * made the row, so a POST would always be a conflict.
   */
  async updateProfile(userId: string, dto: UpdateCustomerProfileDto) {
    const profile = await this.getProfile(userId);

    // A referrer can be set once, while the profile is still being completed.
    // Letting it change later would let someone re-attribute a reward.
    let referredById: string | undefined;
    if (dto.referredByCode !== undefined) {
      if (profile.referredById) {
        throw new ConflictException({
          code: ErrorCode.DUPLICATE_RESOURCE,
          message: 'A referral is already recorded on this account',
        });
      }
      referredById = await this.resolveReferrer(dto.referredByCode);
    }

    // The email is on `User`, so it is a second write and its own refusal.
    // Checked before the profile write rather than after, so a taken email
    // does not leave half the form saved.
    if (dto.email !== undefined && dto.email !== profile.user.email) {
      if (await this.repo.emailTaken(userId, dto.email)) {
        throw new ConflictException({
          code: ErrorCode.DUPLICATE_RESOURCE,
          message: 'That email is already used by another account',
        });
      }
      await this.repo.updateUserEmail(userId, dto.email);
    }

    await this.repo.updateProfile(profile.id, {
      ...(dto.name !== undefined && { name: dto.name }),
      ...(dto.gender !== undefined && { gender: dto.gender }),
      ...(dto.dob !== undefined && { dob: parseCalendarDate(dto.dob) }),
      ...(dto.goal !== undefined && { goal: dto.goal }),
      ...(dto.healthNotes !== undefined && { healthNotes: dto.healthNotes }),
      ...(referredById && { referredBy: { connect: { id: referredById } } }),
    });

    // Re-read rather than returning the update: the response then carries the
    // same shape as GET /profile — `user` and `isComplete` included — so the
    // client can use it to repaint the form.
    return this.getProfile(userId);
  }

  /** A referral code that doesn't resolve is a typo, not a server error. */
  private async resolveReferrer(code: string): Promise<string> {
    if (!isValidReferralCode(code)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'That referral code is not valid',
      });
    }
    const referrer = await this.repo.findProfileByReferralCode(
      normaliseReferralCode(code),
    );
    if (!referrer) {
      throw new BadRequestException({
        code: ErrorCode.NOT_FOUND,
        message: 'That referral code does not exist',
      });
    }
    return referrer.id;
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: unknown }).code === 'P2002'
    );
  }
}
