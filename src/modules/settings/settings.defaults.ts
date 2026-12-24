import {
  DEFAULT_EXPERIENCE,
  type ExperiencePolicy,
} from './experience.defaults';

/**
 * Every value the spec calls "admin-configurable" lives here as a typed
 * default and is overridden by an AppSetting row. Nothing in the domain code
 * may hard-code these numbers — section 12 of the spec lists most of them as
 * still awaiting client confirmation, so they will change.
 */

/** Cancellation refund slabs (spec 3.5), as percentages of session value. */
export interface RefundSlabs {
  moreThan24hPercent: number;
  between2And24hPercent: number;
  lessThan2hPercent: number;
  afterCheckInPercent: number;
  /** Teacher- or admin-initiated cancellation. */
  providerCancelPercent: number;
  /** Goodwill wallet credit added when the provider cancels or no-shows. */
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

export interface PaymentPolicy {
  /** Unpaid bookings expire and release their slots (spec 3.1). */
  slotHoldMinutes: number;
  taxPercent: number;
  /** Free travel radius; beyond it the distance slabs apply. */
  freeTravelRadiusKm: number;
  travelSlabs: { uptoKm: number; charge: number }[];
}

export interface PayoutPolicy {
  /** Dispute window before an earning becomes payable (spec 3.7). */
  disputeWindowHours: number;
  defaultCommissionPercent: number;
  tdsPercent: number;
  minimumPayoutAmount: number;
  /** 0 = Sunday. The weekly batch job runs on this day. */
  payoutCycleDay: number;
}

export interface ReviewPolicy {
  /** Double-blind publishing window (spec 4.4). */
  windowDays: number;
  /** How long the author may edit after submitting. */
  editLockHours: number;
  /** Ratings at or below this are auto-flagged for moderation. */
  autoFlagAtOrBelow: number;
  /** Two of these inside lowRatingWindowDays raises an ops alert (spec 4.6). */
  lowRatingThreshold: number;
  lowRatingWindowDays: number;
}

/** Guessing at a session's Start OTP or End OTP — `SessionCodeLock`. */
export interface SessionCodePolicy {
  /** Wrong tries at one code of one session before it is locked. */
  maxWrongTries: number;
  /** How long it then takes no code at all. */
  lockMinutes: number;
}

/** Customer account limits. */
export interface CustomerPolicy {
  /**
   * Saved addresses per customer. A cap at all is about abuse and about the
   * address picker staying usable, not storage.
   */
  maxAddresses: number;
}

/**
 * Teacher onboarding and KYC (spec 3.6). Which documents an applicant must
 * produce is a client policy decision — section 12 leaves "empanelled or
 * salaried" open, and a salaried model would drop the PAN and bank
 * requirements — so the list is configurable, never a constant in the code.
 */
export interface OnboardingPolicy {
  /** Must be uploaded before the applicant can submit for review. */
  requiredDocuments: string[];
  /** Offered for upload on page 16 but never gating submit or approval. */
  optionalDocuments: string[];
  /**
   * Must be `VERIFIED` before the applicant can reach `APPROVED`. A subset of
   * `requiredDocuments`: a yoga certificate is checked by a human, an address
   * proof is not worth blocking approval on.
   */
  verificationRequired: string[];
  /** Pipeline steps that may be skipped — ops reality, not every hire demos. */
  screeningCallRequired: boolean;
  demoSessionRequired: boolean;
  /** Rejected by the upload endpoint, before anything is written. */
  maxFileSizeMb: number;
  allowedMimeTypes: string[];
  /**
   * Document types a provider may hold **more than one of** (client,
   * 01-12-2026: "for uploading multiple certification only for
   * certification"). Every other type still replaces its predecessor, which is
   * what keeps one PAN scan per provider.
   */
  multiUploadDocuments: string[];
  /** Ceiling on a multi-upload type, so an upload loop cannot fill the bucket. */
  maxDocumentsPerType: number;
  /** Lead time on the document-expiry reminder job. */
  expiryReminderDays: number;
  /** Signed download URLs for KYC files live this long (spec 10.1). */
  signedUrlTtlMinutes: number;
}

/**
 * Numbers the trainer app's own screens need and nothing else does. Both are
 * working assumptions — the client has set neither — and they live here
 * rather than in the service so agreeing a value is a config change.
 */
export interface TrainerAppPolicy {
  /** Page 38's Active / Inactive split: how stale a client may be. */
  clientActiveWindowDays: number;
  /** Page 57's bar chart: how many months of columns it draws. */
  earningsChartMonths: number;
}

/**
 * §3.11 / §5.11 support contact details, for the customer app's Support tab
 * and the website's contact page (client, 27-11-2026: contact-only — there is
 * no inquiry module, and the client has not asked for one).
 *
 * Every value is a setting rather than a constant for the usual reason: a
 * helpline that changes must not need a release. The defaults below are
 * **placeholders and are not the client's real numbers** — they are the
 * office details on the scope document's own footer, so nothing here invents
 * a contact that does not exist. Override the `support` row in
 * `app_settings` with the real ones.
 */
export interface SupportPolicy {
  phone: string;
  /** Digits only, no `+`, as `wa.me/` wants them. Blank hides the row. */
  whatsapp: string;
  email: string;
  /** Shown under the rows, e.g. "Mon–Sat, 8:00 AM – 8:00 PM". */
  hours: string;
  /** Postal address, as one line. Blank hides the row. */
  address: string;
}

export interface HelloFitSettings {
  refundSlabs: RefundSlabs;
  reschedulePolicy: ReschedulePolicy;
  assignment: AssignmentPolicy;
  scheduling: SchedulingPolicy;
  payment: PaymentPolicy;
  payout: PayoutPolicy;
  review: ReviewPolicy;
  sessionCode: SessionCodePolicy;
  customer: CustomerPolicy;
  onboarding: OnboardingPolicy;
  /** The four page-16 experience options — `experience.defaults.ts`. */
  experience: ExperiencePolicy;
  trainerApp: TrainerAppPolicy;
  support: SupportPolicy;
}

/**
 * Defaults taken from the spec. Where the spec leaves a value open (section
 * 12), the value here is a working assumption flagged for confirmation.
 */
export const DEFAULT_SETTINGS: HelloFitSettings = {
  refundSlabs: {
    moreThan24hPercent: 100,
    between2And24hPercent: 75,
    lessThan2hPercent: 50,
    afterCheckInPercent: 0,
    providerCancelPercent: 100,
    providerCancelGoodwill: 100,
    customerNoShowChargePercent: 100,
  },
  reschedulePolicy: {
    freeBeyondHours: 24,
    freeRescheduleCountWithin24h: 1,
    blockedWithinHours: 2,
  },
  assignment: {
    weights: {
      rating: 25,
      distance: 20,
      reliability: 20,
      preferenceMatch: 15,
      loadBalancing: 10,
      continuity: 10,
    },
    offerTimeoutMinutes: 10,
    maxCascadeAttempts: 3,
    maxDistanceKm: 25,
  },
  scheduling: {
    defaultSessionGapMin: 15,
    minSessionGapMin: 0,
    maxSessionGapMin: 120,
    slotGranularityMin: 15,
    minLeadTimeMinutes: 120,
    maxAdvanceDays: 60,
    instituteOpenMinute: 5 * 60,
    instituteCloseMinute: 22 * 60,
    endReminderEveryMin: 30,
    noShowWaitMin: 15,
    requireServiceArea: false,
    openWhenNoRules: false,
  },
  payment: {
    slotHoldMinutes: 15,
    taxPercent: 18,
    freeTravelRadiusKm: 5,
    travelSlabs: [
      { uptoKm: 10, charge: 50 },
      { uptoKm: 15, charge: 100 },
      { uptoKm: 25, charge: 150 },
    ],
  },
  payout: {
    disputeWindowHours: 48,
    defaultCommissionPercent: 25,
    tdsPercent: 10,
    minimumPayoutAmount: 500,
    payoutCycleDay: 1,
  },
  review: {
    windowDays: 7,
    editLockHours: 24,
    autoFlagAtOrBelow: 1,
    lowRatingThreshold: 3,
    lowRatingWindowDays: 30,
  },
  sessionCode: {
    maxWrongTries: 5,
    lockMinutes: 15,
  },
  customer: {
    maxAddresses: 10,
  },
  trainerApp: {
    /**
     * Page 38 splits the trainer's client list into Active and Inactive. A
     * client counts as active with an upcoming session, or a delivered one
     * inside this window. Working assumption — the client has not given a
     * number, and it is a setting so agreeing one is config, not code.
     */
    clientActiveWindowDays: 60,
    /** Page 57's chart: how many months of earnings the bars cover. */
    earningsChartMonths: 6,
  },
  onboarding: {
    // Working assumption: empanelled teachers, so PAN and bank details are
    // needed to pay them and police verification is needed to send them into
    // a customer's home. Confirm with the client (spec section 12).
    // No PHOTO here (client, 26-11-2026): the profile photo is taken on page
    // 12's basic information, so page 16 must not ask for it a second time.
    // Police verification is optional (client, 10-12-2026): page 16 still
    // offers the row, but it no longer gates submit or approval.
    requiredDocuments: [
      'ID_PROOF',
      'ADDRESS_PROOF',
      'PAN',
      'BANK_DETAILS',
      'YOGA_CERTIFICATION',
    ],
    optionalDocuments: ['POLICE_VERIFICATION'],
    verificationRequired: [
      'ID_PROOF',
      'PAN',
      'BANK_DETAILS',
      'YOGA_CERTIFICATION',
    ],
    // Both off (client, 20-11-2026): the two middle steps were dropped, so
    // the pipeline is APPLIED -> DOCUMENTS_SUBMITTED -> APPROVED. An override
    // row in app_settings can switch either back on.
    screeningCallRequired: false,
    demoSessionRequired: false,
    maxFileSizeMb: 10,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
    ],
    // Certifications only (client, 01-12-2026). A trainer collects several
    // over a career; there is only ever one PAN.
    multiUploadDocuments: ['YOGA_CERTIFICATION'],
    maxDocumentsPerType: 10,
    expiryReminderDays: 30,
    signedUrlTtlMinutes: 15,
  },
  experience: DEFAULT_EXPERIENCE,
  support: {
    // Placeholders off the scope document's own footer, NOT the client's
    // real support line. Override the `support` row in `app_settings`.
    phone: '+91 20 0000 0000',
    whatsapp: '',
    email: 'support@hellofit.in',
    hours: 'Mon-Sat, 8:00 AM - 8:00 PM',
    address:
      'Turnkey Infotech, Office No. 7 Indraprastha Chambers, Karve Road, Kothrud, Pune 411029',
  },
};

export type SettingsKey = keyof HelloFitSettings;
