import { Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import {
  CouponService,
  type CouponApplication,
} from '../coupon/coupon.service';
import { quote as computeQuote, type QuoteBreakup } from './pricing.calculator';
import { PricingResolver, type PricingBasis } from './pricing.resolver';
import type { QuoteBookingDto } from './dto/booking.dto';

/** The price shown before payment, and the coupon and input rules behind it. */
@Injectable()
export class BookingQuoteService {
  constructor(
    private readonly settings: SettingsService,
    private readonly coupons: CouponService,
    private readonly pricing: PricingResolver,
  ) {}

  /**
   * Resolves `couponCode` into a rupee discount (PDF 6.9).
   *
   * The coupon is checked against the **service value plus add-ons, before
   * travel** — travel is a cost passed through to the teacher, not margin to
   * discount, and `minBookingAmount` reads as a floor on what was booked
   * rather than on how far the teacher had to ride.
   *
   * Without a code there is no discount. `dto.discount` is a figure the
   * client chose and is ignored — it was once taken at its word, which let
   * anybody name their own price.
   */
  async resolveDiscount(
    customerId: string,
    dto: QuoteBookingDto,
    base: number,
  ): Promise<{ discount?: number; applied: CouponApplication | null }> {
    if (!dto.couponCode) {
      return { applied: null };
    }

    const applied = await this.coupons.validate(
      customerId,
      dto.couponCode,
      base,
    );

    return { discount: applied.discount, applied };
  }

  /**
   * The resolved pricing basis in the shape the calculator takes. Free
   * sessions are excluded: they are delivered, never charged.
   *
   * Nothing here comes from the request. A quote names neither the address
   * nor the trainer, so the server has no distance to charge travel on, and
   * the wallet pays through `PaymentService.payFromWallet`, which takes the
   * money. `distanceKm` and `walletApplied` are accepted and ignored.
   */
  quoteInput(basis: PricingBasis) {
    return {
      unitPrice: basis.unitPrice,
      sessionCount: basis.paidSessionCount,
      participantCount: basis.participantCount,
      percentAdjust: basis.percentAdjust,
      addons: basis.addons,
    };
  }

  /**
   * Price breakup shown before payment (spec 3.1 step 9). Pure read — creates
   * nothing, holds nothing, so the customer can adjust add-ons freely.
   */
  async quote(
    customerId: string,
    dto: QuoteBookingDto,
  ): Promise<
    QuoteBreakup & {
      sessionCount: number;
      freeSessionCount: number;
      currency: string;
      coupon: { code: string; discount: number } | null;
    }
  > {
    const payment = this.settings.get('payment');
    const basis = await this.pricing.resolve(dto);
    const sessionCount = basis.paidSessionCount;

    // Priced once with no discount, to get the base the coupon applies to;
    // then again with the discount the server computed from it.
    const undiscounted = computeQuote(this.quoteInput(basis), payment);

    const { discount, applied } = await this.resolveDiscount(
      customerId,
      dto,
      undiscounted.grossAmount + undiscounted.addonAmount,
    );

    const breakup = computeQuote(
      { ...this.quoteInput(basis), discount },
      payment,
    );

    return {
      ...breakup,
      sessionCount,
      freeSessionCount: basis.freeSessionCount,
      currency: 'INR',
      // US-A09: the applicable discount, displayed before payment.
      coupon: applied
        ? { code: applied.code, discount: applied.discount }
        : null,
    };
  }
}
