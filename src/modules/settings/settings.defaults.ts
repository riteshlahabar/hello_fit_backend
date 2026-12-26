import { DEFAULT_EXPERIENCE } from './experience.defaults';
import type { HelloFitSettings } from './settings.types';

export type * from './booking-policy.types';
export type * from './customer-policy.types';
export type * from './settings.types';
export type * from './trainer-policy.types';

/**
 * Every value the spec calls "admin-configurable" lives here as a typed
 * default and is overridden by an AppSetting row. Nothing in the domain code
 * may hard-code these numbers — section 12 of the spec lists most of them as
 * still awaiting client confirmation, so they will change.
 */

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
    orderOpeningSeconds: 20,
    newsAfterMinutes: 5,
    newsForMinutes: 24 * 60,
    taxPercent: 18,
    freeTravelRadiusKm: 5,
    travelSlabs: [
      { uptoKm: 10, charge: 50 },
      { uptoKm: 15, charge: 100 },
      { uptoKm: 25, charge: 150 },
    ],
  },
  refundRetry: {
    maxTries: 7,
    // 5 min, 30 min, 2 h, 6 h, 24 h, 48 h: a little over three days in all, so
    // an empty gateway balance or a bad key can be put right meanwhile.
    pausesMinutes: [5, 30, 120, 360, 1440, 2880],
    stuckAfterMinutes: 15,
    askPendingEveryMinutes: 60,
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
