/**
 * The home hero exactly as it reads on the live website today.
 *
 * Three things need the same copy and must not keep three versions of it:
 * the seed that creates the row, "Reset to default" on the admin screen, and
 * the website's own fallback when the API is unreachable. This is the one
 * copy; the website's `src/data/home.ts` mirror is checked by
 * `smoke-admin-cms.mjs` so the two cannot drift silently.
 *
 * No image here on purpose. The banner photograph is an upload, and until an
 * administrator makes one the website keeps the built-in picture its CSS has
 * always carried — a seeded URL pointing at someone else's CDN would be a
 * production dependency nobody chose.
 */

export const HOME_HERO_SLUG = 'home-hero';

export interface HomeBannerCopy {
  subTitle: string;
  titleLine1: string;
  titleLine2: string | null;
  titleHighlight: string | null;
  description: string;
  primaryLabel: string;
  primaryHref: string;
  secondaryLabel: string | null;
  secondaryHref: string | null;
  reviewText: string | null;
  reviewStars: number;
  sideSubTitle: string | null;
  sideTitleLine1: string | null;
  sideTitleLine2: string | null;
  sideDescription: string | null;
}

export const HOME_BANNER_DEFAULTS: HomeBannerCopy = {
  subTitle: 'Fitness that fits your life',
  titleLine1: 'Your goals.',
  titleLine2: 'Your space.',
  titleHighlight: 'Your HelloFit.',
  description:
    'Meet the right fitness professional for your goals, your routine, and ' +
    'your space. From personal training to yoga, make every session work for you.',
  primaryLabel: 'Find your trainer',
  primaryHref: '/find-a-trainer',
  secondaryLabel: 'Explore services',
  secondaryHref: '#categories',
  reviewText: 'Built around your time and your place',
  reviewStars: 5,
  sideSubTitle: 'Your time, your place',
  sideTitleLine1: 'Move better.',
  sideTitleLine2: 'Feel stronger.',
  sideDescription: 'Find a fitness professional who fits your lifestyle.',
};
