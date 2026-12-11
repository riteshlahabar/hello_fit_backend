/**
 * The four trainer experience options as the admin ticks them on a question
 * (client, 11-12-2026), in this order. Keys are the
 * `InstructorProfile.experienceOption` values of `settings/experience.defaults.ts`;
 * the labels are the admin's short names for them, used in the CSV/XLSX
 * "Tiers shown" column. A jest case keeps the keys in step with the setting.
 */
export const EXPERIENCE_TIERS = [
  { key: 'PT_UPTO_2Y', label: 'Basic' },
  { key: 'PT_2Y_PLUS', label: 'Standard' },
  { key: 'PT_SP_1Y_PLUS', label: 'Premium' },
  { key: 'PT_SP_3Y_PLUS', label: 'Elite' },
] as const;

export const EXPERIENCE_TIER_KEYS: string[] = EXPERIENCE_TIERS.map((t) => t.key);

/** `['PT_SP_1Y_PLUS','PT_SP_3Y_PLUS']` -> `'Premium, Elite'`, in tier order. */
export function tiersToLabels(keys: string[]): string {
  return EXPERIENCE_TIERS.filter((t) => keys.includes(t.key))
    .map((t) => t.label)
    .join(', ');
}

/**
 * `'premium, ELITE'` -> the keys, or the first label that is not a tier.
 * An empty cell is `[]` — the question does not restrict.
 */
export function labelsToTiers(text: string): { keys: string[] } | { unknown: string } {
  const keys: string[] = [];
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const tier = EXPERIENCE_TIERS.find((t) => t.label.toLowerCase() === part.toLowerCase());
    if (!tier) return { unknown: part };
    if (!keys.includes(tier.key)) keys.push(tier.key);
  }
  return { keys };
}

/**
 * The restriction rule, shared by `GET /providers` and the booking check.
 * Pass the BEFORE_TRAINER questions the customer answered "Yes". Those with a
 * non-empty list restrict; the trainers allowed are the INTERSECTION of their
 * lists. `null` = nothing restricts (show everyone); `[]` = no trainer
 * qualifies. Pure.
 */
export function allowedExperienceFor(
  yesQuestions: { allowedExperienceOptions: string[] }[],
): string[] | null {
  const lists = yesQuestions
    .map((q) => q.allowedExperienceOptions)
    .filter((list) => list.length > 0);
  if (lists.length === 0) return null;

  const [first, ...rest] = lists;
  return [...new Set(first)].filter((key) => rest.every((list) => list.includes(key)));
}
