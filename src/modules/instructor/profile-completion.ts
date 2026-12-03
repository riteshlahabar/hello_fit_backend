/**
 * How complete a provider's profile is, **field by field** — the circular
 * progress ring on trainer-app page 24 (client, 02-12-2026).
 *
 * Not `stageProgressPercent`, which is also in the `onboarding` block and
 * stays there. That one measures the *approval pipeline* — APPLIED to
 * APPROVED — so it jumps 0 to 100 in stage-sized steps and can say 100% about
 * a profile with no bank account. A ring needs the other question: how much of
 * your own profile have you filled in, and what is left.
 *
 * One function, so the ring and page 67's "still needed" list and the
 * registration msg box can never disagree about what counts as done.
 *
 * Pure: no Prisma, no settings injection. The two facts it cannot read off the
 * profile row — a bank account, a published availability range — arrive as
 * booleans from the caller.
 */

export interface CompletionInput {
  name: string;
  photoUrl?: string | null;
  dob?: Date | null;
  bio?: string | null;
  /**
   * The page-14 experience pick, NULL until the trainer chooses one. It
   * replaced `experienceYears` + `qualification` in this block on 03-12-2026
   * (client): registration no longer asks either, so counting them would park
   * every new trainer's ring below 100% with nothing they could fill in.
   */
  experienceOption?: string | null;
  specialisations: string[];
  addressLine?: string | null;
  city?: string | null;
  pincode?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactMobile?: string | null;
  /** From `missingDocuments(policy, documents)` — empty means all uploaded. */
  missingDocuments: string[];
  hasBankAccount: boolean;
  hasAvailabilityRange: boolean;
}

export interface CompletionStep {
  /** Stable key the app maps to a route. Never rename one. */
  key: string;
  label: string;
  done: boolean;
}

export interface ProfileCompletion {
  percent: number;
  completedSteps: number;
  totalSteps: number;
  steps: CompletionStep[];
  /** The first unfinished step, for the ring's tap target. Null at 100%. */
  nextStep: string | null;
}

const filled = (value?: string | null): boolean =>
  typeof value === 'string' && value.trim().length > 0;

/**
 * The eight steps, in the order the wizard asks them.
 *
 * **Gender is deliberately not counted**, though page 12 stars it. The column
 * defaults to `UNDISCLOSED` and "Prefer not to say" *is* `UNDISCLOSED`, so a
 * provider who answered and one who never saw the field are indistinguishable
 * without a migration — and counting it would park that provider's ring below
 * 100% forever with nothing they could do about it. Starring it on the screen
 * is what the client asked for and that still holds; the ring measures what it
 * can actually measure.
 *
 * `email` is not counted either: it is optional on page 12 and on page 66.
 */
export function profileCompletion(input: CompletionInput): ProfileCompletion {
  const steps: CompletionStep[] = [
    {
      key: 'photo',
      label: 'Profile photo',
      done: filled(input.photoUrl),
    },
    {
      key: 'personal',
      label: 'Personal details',
      done: filled(input.name) && input.dob instanceof Date,
    },
    {
      key: 'address',
      label: 'Address and emergency contact',
      done:
        filled(input.addressLine) &&
        filled(input.city) &&
        filled(input.pincode) &&
        filled(input.emergencyContactName) &&
        filled(input.emergencyContactRelation) &&
        filled(input.emergencyContactMobile),
    },
    {
      key: 'professional',
      label: 'Professional background',
      done:
        filled(input.experienceOption) &&
        // The same 20 characters page 14 enforces, so the ring cannot call a
        // bio done that the screen would refuse to save.
        (input.bio ?? '').trim().length >= 20,
    },
    {
      key: 'categories',
      label: 'Fitness categories',
      done: input.specialisations.length > 0,
    },
    {
      key: 'documents',
      label: 'Verification documents',
      done: input.missingDocuments.length === 0,
    },
    {
      key: 'bank',
      label: 'Bank and payout details',
      done: input.hasBankAccount,
    },
    {
      key: 'availability',
      label: 'Availability',
      done: input.hasAvailabilityRange,
    },
  ];

  const completedSteps = steps.filter((step) => step.done).length;

  return {
    percent: Math.round((completedSteps / steps.length) * 100),
    completedSteps,
    totalSteps: steps.length,
    steps,
    nextStep: steps.find((step) => !step.done)?.key ?? null,
  };
}
