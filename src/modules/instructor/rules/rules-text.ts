/**
 * The Rules & Regulations a trainer reads and signs on the last step of
 * registration (client, 24-12-2026).
 *
 * **This is the only file to edit when HelloFit sends the final rules**: change
 * `rules`, empty `notice`, and give `version` a new value. The app fetches this
 * text, so no new app build is needed.
 *
 * `version` is stored with every signature. A new value means the text changed,
 * so an applicant who has not submitted yet signs the new one. Trainers already
 * submitted or approved are not asked again. At most 40 characters.
 */
export interface RulesText {
  version: string;
  title: string;
  /** Shown above the rules. Empty shows nothing. */
  notice: string;
  rules: string[];
}

export const RULES: RulesText = {
  version: 'sample-1',
  title: 'Rules & Regulations',
  notice: "Sample text: to be replaced by HelloFit's final rules",
  rules: [
    'Reach every session on time. If you are running late, tell the customer.',
    'Be polite and respectful to the customer and everyone in their home.',
    'Keep every session safe. Ask about injuries before you start, and stop if the customer feels unwell.',
    'Come clean and neatly dressed, and keep your equipment clean.',
    'Take bookings and payments only through HelloFit. Do not make private deals with customers.',
    'If you cannot attend a session, cancel it in the app as early as you can.',
    "Keep the customer's name, address, phone number and health details private.",
  ],
};
