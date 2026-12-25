import { eligible } from '../../../test/matching-candidate-fixture';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { rankCandidates, rejectionReason } from './matching.calculator';

const policy = DEFAULT_SETTINGS.assignment;

describe('rejectionReason — hard filters', () => {
  it('accepts a fully eligible teacher', () => {
    expect(rejectionReason(eligible, policy)).toBeNull();
  });

  it.each([
    ['INACTIVE', { isActive: false }],
    ['KYC_NOT_VERIFIED', { kycVerified: false }],
    ['SERVICE_NOT_OFFERED', { offersService: false }],
    ['AREA_NOT_SERVED', { servesArea: false }],
    ['NO_AVAILABILITY', { availabilityCovers: false }],
    ['CLASH', { hasClash: true }],
    ['ON_LEAVE', { onLeave: true }],
    ['DAILY_CAP_REACHED', { sessionsToday: 4 }],
  ])('rejects with %s', (reason, override) => {
    expect(rejectionReason({ ...eligible, ...override }, policy)).toBe(reason);
  });

  it('rejects beyond the teacher own travel radius', () => {
    expect(
      rejectionReason({ ...eligible, distanceKm: 20, travelRadiusKm: 15 }, policy),
    ).toBe('OUTSIDE_TRAVEL_RADIUS');
  });

  it('rejects beyond the policy maximum even if the teacher would travel further', () => {
    expect(
      rejectionReason(
        { ...eligible, distanceKm: 30, travelRadiusKm: 50 },
        policy,
      ),
    ).toBe('OUTSIDE_TRAVEL_RADIUS');
  });
});

describe('rankCandidates', () => {
  it('separates eligible from rejected and explains each rejection', () => {
    const { ranked, rejected } = rankCandidates(
      [
        eligible,
        { ...eligible, instructorId: 'i2', onLeave: true },
        { ...eligible, instructorId: 'i3', kycVerified: false },
      ],
      {},
      policy,
    );

    expect(ranked).toHaveLength(1);
    expect(rejected).toEqual([
      { instructorId: 'i2', reason: 'ON_LEAVE' },
      { instructorId: 'i3', reason: 'KYC_NOT_VERIFIED' },
    ]);
  });

  it('orders best first', () => {
    const { ranked } = rankCandidates(
      [
        { ...eligible, instructorId: 'weak', ratingAvg: 2, distanceKm: 20 },
        { ...eligible, instructorId: 'strong', ratingAvg: 5, distanceKm: 1 },
      ],
      {},
      policy,
    );

    expect(ranked[0].instructorId).toBe('strong');
  });

  it('breaks ties deterministically so a cascade can be replayed', () => {
    const first = rankCandidates(
      [
        { ...eligible, instructorId: 'bbb' },
        { ...eligible, instructorId: 'aaa' },
      ],
      {},
      policy,
    );
    const second = rankCandidates(
      [
        { ...eligible, instructorId: 'aaa' },
        { ...eligible, instructorId: 'bbb' },
      ],
      {},
      policy,
    );

    expect(first.ranked.map((r) => r.instructorId)).toEqual(['aaa', 'bbb']);
    expect(second.ranked.map((r) => r.instructorId)).toEqual(['aaa', 'bbb']);
  });

  it('returns nothing rankable when every candidate fails a filter', () => {
    const { ranked } = rankCandidates(
      [{ ...eligible, hasClash: true }],
      {},
      policy,
    );

    expect(ranked).toEqual([]);
  });
});
