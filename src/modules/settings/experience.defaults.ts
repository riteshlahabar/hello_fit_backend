/**
 * The four experience options a trainer picks from on page 16 (client,
 * 02-12-2026), and what each one is worth.
 *
 * The client gave these as four sentences, not as two fields — "0 to 2 years
 * with mandatory Personal Trainer certification" is one radio option, so
 * experience and certification are never asked separately. Each option
 * therefore carries its own mandatory certificate list and its own percent.
 *
 * It lives in its own file, and as a **setting**, for two reasons the client
 * asked for directly: the labels and percents must be changeable without a
 * release, and nothing about them may be hard-coded in a screen. The trainer
 * app and the admin panel both read this list from the API; neither spells an
 * option out in Dart or TSX.
 *
 * On the two percents: `trainerSharePct` is the number in the client's note —
 * what the trainer keeps. `commissionPct` is what the platform keeps and is
 * the one that reaches `InstructorProfile.commissionPct`, because that column
 * has always held the platform's cut. Both are stored rather than one being
 * derived from the other, so an override can set a pair that does not add up
 * to 100 if the client ever prices it that way.
 */
export interface ExperienceOption {
  /** Stored in `InstructorProfile.experienceOption`; never shown to a person. */
  key: string;
  /** The radio label, verbatim from the client's note. */
  label: string;
  /**
   * `DocumentType` values that must be on file for this option — uploaded
   * before the trainer can submit, `VERIFIED` before an admin can approve.
   * Appended to the onboarding policy's two lists by
   * `modules/instructor/experience-options.ts`.
   */
  certificates: string[];
  /** What the trainer keeps, as a percent. The client's number. */
  trainerSharePct: number;
  /** What the platform keeps — suggested to the admin at verification. */
  commissionPct: number;
}

export interface ExperiencePolicy {
  options: ExperienceOption[];
}

const PERSONAL_TRAINER = 'PERSONAL_TRAINER_CERT';
const SPECIAL_POPULATION = 'SPECIAL_POPULATION_CERT';

export const DEFAULT_EXPERIENCE: ExperiencePolicy = {
  options: [
    {
      key: 'PT_UPTO_2Y',
      label: '0 to 2 years with mandatory Personal Trainer certification',
      certificates: [PERSONAL_TRAINER],
      trainerSharePct: 55,
      commissionPct: 45,
    },
    {
      key: 'PT_2Y_PLUS',
      label: '2+ years with mandatory Personal Trainer certification',
      certificates: [PERSONAL_TRAINER],
      trainerSharePct: 60,
      commissionPct: 40,
    },
    {
      key: 'PT_SP_1Y_PLUS',
      label:
        '1+ year with mandatory Personal Trainer and Special Population certifications',
      certificates: [PERSONAL_TRAINER, SPECIAL_POPULATION],
      trainerSharePct: 65,
      commissionPct: 35,
    },
    {
      key: 'PT_SP_3Y_PLUS',
      label:
        '3+ years with mandatory Personal Trainer and Special Population certifications',
      certificates: [PERSONAL_TRAINER, SPECIAL_POPULATION],
      trainerSharePct: 70,
      commissionPct: 30,
    },
  ],
};
