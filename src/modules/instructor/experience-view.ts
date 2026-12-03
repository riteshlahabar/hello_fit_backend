import { findExperienceOption } from './experience-options';
import type { ExperiencePolicy } from '../settings/experience.defaults';

/**
 * The experience option on the wire — two shapes, because the two surfaces are
 * allowed to know different things (client, 02-12-2026).
 *
 * The trainer app gets the list to draw the radio and the upload slots, with
 * `trainerSharePct` — their own share, which is theirs to see. It does **not**
 * get `commissionPct`: that is the platform's cut, and the rule that it is
 * never published (`state/pricing-rules.md`) is older than this screen.
 *
 * The admin panel gets the pick plus the commission the option suggests, which
 * is the number the reviewer types at verification.
 */

/** The radio list page 16 draws. */
export function trainerExperienceOptions(policy: ExperiencePolicy) {
  return policy.options.map((option) => ({
    key: option.key,
    label: option.label,
    /** Which upload slots this option turns on, and makes mandatory. */
    certificates: option.certificates,
    trainerSharePct: option.trainerSharePct,
  }));
}

/**
 * What the verification screen shows beside the commission field. `option` is
 * null for a trainer who has not picked — and also for a stale key the client
 * has since edited out of the list, which the reviewer sees as "not picked"
 * rather than as a label that no longer exists.
 */
export function adminExperienceView(
  policy: ExperiencePolicy,
  key: string | null | undefined,
) {
  const option = findExperienceOption(policy, key);

  return {
    experience: option
      ? {
          option: option.key,
          label: option.label,
          certificates: option.certificates,
          trainerSharePct: option.trainerSharePct,
          /**
           * The platform's cut this option suggests. A suggestion only — the
           * admin may type a different figure, and whatever is on
           * `InstructorProfile.commissionPct` is what the payout uses.
           */
          suggestedCommissionPct: option.commissionPct,
        }
      : {
          option: null,
          label: null,
          certificates: [],
          suggestedCommissionPct: null,
        },
  };
}

/**
 * The whole list for the verification screen, commission included — so the
 * reviewer can see what a different pick would be worth before changing it,
 * and the dialog can fill the commission field from the pick rather than
 * spelling four percents into TSX.
 */
export function adminExperienceOptions(policy: ExperiencePolicy) {
  return policy.options.map((option) => ({
    key: option.key,
    label: option.label,
    certificates: option.certificates,
    trainerSharePct: option.trainerSharePct,
    commissionPct: option.commissionPct,
  }));
}
