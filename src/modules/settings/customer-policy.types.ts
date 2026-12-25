/** Policy shapes for the customer's side: reviews, session codes, account limits and support. */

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
 * §3.11 / §5.11 support contact details, for the customer app's Support tab
 * and the website's contact page. The messages sent from that page are
 * `modules/support` (client, 24-12-2026).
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
