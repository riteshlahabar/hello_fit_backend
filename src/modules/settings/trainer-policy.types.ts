/** Policy shapes for the trainer's side: payouts, onboarding and the trainer app. */

export interface PayoutPolicy {
  /** Dispute window before an earning becomes payable (spec 3.7). */
  disputeWindowHours: number;
  defaultCommissionPercent: number;
  tdsPercent: number;
  minimumPayoutAmount: number;
  /** 0 = Sunday. The weekly batch job runs on this day. */
  payoutCycleDay: number;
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
