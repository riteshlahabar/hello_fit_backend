/** Policy shapes for a booking: cancelling, moving, assigning, scheduling and paying. */

/** Cancellation refund slabs (spec 3.5), as percentages of what was paid. */
export interface RefundSlabs {
  moreThan24hPercent: number;
  between2And24hPercent: number;
  lessThan2hPercent: number;
  afterCheckInPercent: number;
  /** Teacher- or admin-initiated cancellation. */
  providerCancelPercent: number;
  /** Goodwill wallet credit when the trainer cancels or no-shows; not an admin. */
  providerCancelGoodwill: number;
  /** Charged to the customer on a no-show, as a percentage. */
  customerNoShowChargePercent: number;
}

/** Reschedule policy (spec 3.5). */
export interface ReschedulePolicy {
  freeBeyondHours: number;
  freeRescheduleCountWithin24h: number;
  blockedWithinHours: number;
}

/** Auto-assignment scoring weights (spec 3.3). Must total 100. */
export interface MatchingWeights {
  rating: number;
  distance: number;
  reliability: number;
  preferenceMatch: number;
  loadBalancing: number;
  continuity: number;
}

export interface AssignmentPolicy {
  weights: MatchingWeights;
  /** Minutes a teacher has to accept an offer before it cascades. */
  offerTimeoutMinutes: number;
  /** Failed offers before the session lands in the admin queue. */
  maxCascadeAttempts: number;
  /** Beyond this, distance scores zero. */
  maxDistanceKm: number;
}

export interface SchedulingPolicy {
  /**
   * Break between two sessions of one trainer, in minutes, until that trainer
   * sets their own on page 67 (client, 22-12-2026; replaces the 15-12-2026
   * "no travel gap"). A new key on purpose: the saved `app_settings` row still
   * pins the old `defaultTravelBufferMin` to 0.
   */
  defaultSessionGapMin: number;
  /** The least and the most a trainer may set it to. */
  minSessionGapMin: number;
  maxSessionGapMin: number;
  /** Step a trainer's own slot times must fall on. */
  slotGranularityMin: number;
  /** A slot must start at least this far in the future. */
  minLeadTimeMinutes: number;
  /** How far ahead the customer may book. */
  maxAdvanceDays: number;
  instituteOpenMinute: number;
  instituteCloseMinute: number;
  /**
   * How often a trainer is reminded, by popup and by push, that a started
   * session is past its end and still open (client, 24-12-2026). It replaces
   * `autoCompleteGraceMin`; a saved row still holding that key is harmless.
   */
  endReminderEveryMin: number;
  /** How long the teacher waits before a customer no-show may be marked. */
  noShowWaitMin: number;
  /**
   * Whether a provider must cover the session address's area to be offered.
   *
   * **Off until the provider app can set coverage** (client, 23-11-2026).
   * `instructor_service_areas` is read by `findSlots` and written by nothing —
   * PDF §4.2/US-P03 puts "enter service areas" in the provider app, which is
   * unbuilt — so with this on, every slot grid on every surface is empty by
   * construction and the customer reads it as "nobody is free". Turn it on
   * (an `app_settings` row, no code change) the day coverage is real data.
   */
  requireServiceArea: boolean;
  /**
   * Whether a provider who has set **no** availability is treated as open
   * across the institute window.
   *
   * **Off from 02-12-2026** (client): *"now we make by default hardcoded we
   * require trainer wise"*. It was on from 21-11-2026 as a stopgap — nothing
   * wrote `availability_rules`, so every grid on every surface was the same
   * 05:00-22:00 window and no trainer's real hours were enforced anywhere.
   * Page 67 now writes them, so an empty rule set means what it says: this
   * trainer is not bookable yet.
   *
   * Kept as a switch rather than deleted because it is the only way back if a
   * surface is found still reading the old behaviour — an `app_settings` row,
   * no code change. Policy is never hard-coded (`state/domain-rules.md`).
   */
  openWhenNoRules: boolean;
}

/** Trying a refund to the card or UPI again when the gateway did not take it. */
export interface RefundRetryPolicy {
  /** Tries in all, the first one included. */
  maxTries: number;
  /** Minutes to wait after the 1st, 2nd, ... failed try. The last one repeats. */
  pausesMinutes: number[];
  /**
   * A try with no result after this long was interrupted. Keep it well above
   * the few half-minute gateway calls one try can take.
   */
  stuckAfterMinutes: number;
  /** How often the gateway is asked after a refund it has not finished. */
  askPendingEveryMinutes: number;
}

export interface PaymentPolicy {
  /** Unpaid bookings expire and release their slots (spec 3.1). */
  slotHoldMinutes: number;
  /** How long the gateway gets to open an order. */
  orderOpeningSeconds: number;
  /** A customer still not told of a payment is told after this long... */
  newsAfterMinutes: number;
  /** ...unless the payment is older than this. */
  newsForMinutes: number;
  taxPercent: number;
  /** Free travel radius; beyond it the distance slabs apply. */
  freeTravelRadiusKm: number;
  travelSlabs: { uptoKm: number; charge: number }[];
}
