import {
  homeBlockedReason,
  publicFirstName,
  type HomeCandidate,
} from './review-home.rules';

const review = (over: Partial<HomeCandidate> = {}): HomeCandidate => ({
  direction: 'CUSTOMER_TO_INSTRUCTOR',
  state: 'PUBLISHED',
  comment: 'Good session',
  openReports: 0,
  ...over,
});

describe('homeBlockedReason', () => {
  it('allows a published customer review with text', () => {
    expect(homeBlockedReason(review())).toBeNull();
  });

  it.each(['PENDING', 'SUBMITTED', 'FLAGGED', 'HIDDEN', 'EXPIRED'] as const)(
    'refuses a %s review',
    (state) => {
      expect(homeBlockedReason(review({ state }))).toEqual(expect.any(String));
    },
  );

  it('refuses a review with an open report', () => {
    expect(homeBlockedReason(review({ openReports: 1 }))).toMatch(/Reported/);
  });

  it.each([null, '', '  \n '])('refuses a review with no text (%j)', (comment) => {
    expect(homeBlockedReason(review({ comment }))).toMatch(/No review text/);
  });

  it("refuses a trainer's internal review", () => {
    expect(
      homeBlockedReason(review({ direction: 'INSTRUCTOR_TO_CUSTOMER' })),
    ).toMatch(/internal/);
  });
});

describe('publicFirstName', () => {
  it.each([
    ['Priya Sharma', 'Priya'],
    ['  Rohit   Kumar Patil ', 'Rohit'],
    ['प्रिया शर्मा', 'प्रिया'],
    ['', 'HelloFit customer'],
    [null, 'HelloFit customer'],
    ['9876543210', 'HelloFit customer'],
    ['a.b@mail.com', 'HelloFit customer'],
  ])('%j -> %s', (name, expected) => {
    expect(publicFirstName(name)).toBe(expected);
  });
});
