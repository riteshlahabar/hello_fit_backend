import { Injectable } from '@nestjs/common';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import {
  CouponService,
  type CouponApplication,
} from '../coupon/coupon.service';
import type { PreparedAnswer } from '../questionnaire/answer.rules';
import { nextBookingCode } from './booking-code';
import type { Occurrence } from './booking-occurrences';
import { BookingSlotCheckService } from './booking-slot-check.service';
import type { QuoteBreakup } from './pricing.calculator';
import type { PricingBasis } from './pricing.resolver';
import { mintSessionCodes } from './session-codes';
import type { CreateBookingDto } from './dto/booking.dto';

export interface BookingDraft {
  customerId: string;
  dto: CreateBookingDto;
  basis: PricingBasis;
  address: { id: string };
  occurrences: Occurrence[];
  sessionCount: number;
  breakup: QuoteBreakup;
  sessionValues: number[];
  applied: CouponApplication | null;
  answers: PreparedAnswer[];
  holdExpiresAt: Date;
}

/** The one transaction that writes a new booking and everything under it. */
@Injectable()
export class BookingWriterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coupons: CouponService,
    private readonly slotCheck: BookingSlotCheckService,
  ) {}

  async write(draft: BookingDraft) {
    const { customerId, dto, basis, address, occurrences } = draft;
    const { sessionCount, breakup, sessionValues, applied } = draft;
    const { answers, holdExpiresAt } = draft;
    const { service, pkg, addons } = basis;

    return this.prisma.$transaction(async (tx) => {
      // First, and in here: the time stays this customer's until the commit.
      await this.slotCheck.assertTeacherFree(
        tx,
        dto,
        service.id,
        address.id,
        occurrences,
      );

      const created = await tx.booking.create({
        data: {
          code: await nextBookingCode(tx),
          customerId,
          serviceId: service.id,
          packageId: pkg?.id,
          addressId: address.id,
          type: pkg ? 'PACKAGE' : 'SINGLE',
          sessionCount,
          participantCount: basis.participantCount,
          grossAmount: breakup.grossAmount,
          discount: breakup.discount,
          travelCharge: breakup.travelCharge,
          addonAmount: breakup.addonAmount,
          tax: breakup.tax,
          walletApplied: breakup.walletApplied,
          payable: breakup.payable,
          paymentStatus: 'UNPAID',
          source: dto.source ?? 'APP_CUSTOMER',
          couponId: applied?.couponId,
          // Cast because Prisma's Json input type does not accept an open
          // Record; the DTO has already validated this is a plain object.
          preferences: (dto.preferences ?? undefined) as
            | Prisma.InputJsonValue
            | undefined,
          holdExpiresAt,
          sessions: {
            create: occurrences.map((occurrence, index) => ({
              sequence: index + 1,
              serviceId: service.id,
              sessionDate: occurrence.date,
              fromMinute: occurrence.fromMinute,
              toMinute: occurrence.toMinute,
              durationMin: service.durationMin,
              addressId: address.id,
              instructorId: dto.instructorId,
              status: 'PENDING_PAYMENT',
              sessionValue: sessionValues[index],
              // Start OTP and End OTP. The customer's own; no trainer
              // route ever returns either.
              ...mintSessionCodes(),
            })),
          },
        },
      });

      // Read back explicitly rather than relying on `include` through the
      // nested create — the sessions are needed for the history rows below.
      const sessions = await tx.bookingSession.findMany({
        where: { bookingId: created.id },
        orderBy: { sequence: 'asc' },
      });

      // Inside the transaction, and conditional on the cap: two customers
      // racing for the last redemption cannot both win, and a lost race
      // rolls the whole booking back rather than discounting for free.
      if (applied) {
        await this.coupons.redeem(tx, applied.couponId, applied.usageLimit);
      }

      if (dto.addonIds?.length) {
        await tx.bookingAddon.createMany({
          data: addons.map((line) => ({
            bookingId: created.id,
            addonId: line.addonId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
          })),
        });
      }

      if (answers.length) {
        await tx.bookingQuestionAnswer.createMany({
          data: answers.map((row) => ({ bookingId: created.id, ...row })),
        });
      }

      // Every transition is recorded — this is the trail support and finance
      // work from (spec 3.2).
      await tx.bookingStatusHistory.createMany({
        data: sessions.map((session) => ({
          bookingId: created.id,
          sessionId: session.id,
          toStatus: 'PENDING_PAYMENT' as const,
          actorType: 'CUSTOMER' as const,
          actorId: customerId,
          reason: 'Booking created',
        })),
      });

      return { ...created, sessions };
    }, QUEUED_TRANSACTION);
  }
}
