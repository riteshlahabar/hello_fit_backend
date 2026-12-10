/**
 * The mandatory questionnaire's one policy value (client docx "Mandatory
 * Questioner", 10-12-2026).
 *
 * The docx says a "Yes" to a restricting question means "Only Tier 3 & 4
 * Trainer visible". There is no tier column: the four tiers are the four
 * page-14 experience options (`experience.defaults.ts`), and 3 and 4 are the
 * two that carry the Special Population certificate. Which option keys count
 * as "Tier 3 & 4" is therefore a setting, not a constant — overridden by the
 * `questionnaire` row in `app_settings`.
 */
export interface QuestionnairePolicy {
  /** `InstructorProfile.experienceOption` keys a restricted search may show. */
  restrictedExperienceOptions: string[];
}

export const DEFAULT_QUESTIONNAIRE: QuestionnairePolicy = {
  restrictedExperienceOptions: ['PT_SP_1Y_PLUS', 'PT_SP_3Y_PLUS'],
};
