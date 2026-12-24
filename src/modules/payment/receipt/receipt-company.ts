import { DEFAULT_SETTINGS } from '../../settings/settings.defaults';

export interface CompanyContact {
  address: string;
  phone: string;
  email: string;
}

const PLACEHOLDER = DEFAULT_SETTINGS.support;

/**
 * The company details the client has really given us.
 *
 * The built-in support block is a placeholder (`settings.defaults.ts` says
 * so), and a made-up phone number does not belong on a receipt. A field still
 * equal to its placeholder is left out until the `support` row in
 * `app_settings` holds the real one.
 */
export function companyLines(contact: CompanyContact): string[] {
  return (['address', 'phone', 'email'] as const)
    .filter((key) => contact[key]?.trim() !== PLACEHOLDER[key])
    .map((key) => contact[key]?.trim())
    .filter(Boolean);
}
