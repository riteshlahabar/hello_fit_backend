import type { Candidate } from '../src/modules/assignment/matching.calculator';

/** A teacher who clears every hard filter; shared by the two `matching*.spec.ts` files. */
export const eligible: Candidate = {
  instructorId: 'i1',
  isActive: true,
  kycVerified: true,
  offersService: true,
  servesArea: true,
  availabilityCovers: true,
  hasClash: false,
  onLeave: false,
  sessionsToday: 0,
  dailySessionCap: 4,
  distanceKm: 3,
  travelRadiusKm: 15,
  ratingAvg: 4.5,
  ratingCount: 40,
  reliabilityScore: 90,
  languages: ['en', 'hi'],
  gender: 'FEMALE',
  pastSessionsWithCustomer: 0,
};
