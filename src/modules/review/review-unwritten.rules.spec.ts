import { unwrittenReviews, type ClosedSession } from './review-unwritten.rules';

describe('unwrittenReviews', () => {
  const session: ClosedSession = {
    id: 'session-1',
    bookingId: 'booking-1',
    instructorId: 'trainer-1',
    booking: { customerId: 'customer-1' },
    reviews: [],
  };

  it('expires both sides when nobody wrote', () => {
    expect(unwrittenReviews(session)).toEqual([
      expect.objectContaining({
        sessionId: 'session-1',
        authorType: 'CUSTOMER',
        authorId: 'customer-1',
        subjectType: 'INSTRUCTOR',
        subjectId: 'trainer-1',
        direction: 'CUSTOMER_TO_INSTRUCTOR',
        overallRating: 0,
        state: 'EXPIRED',
      }),
      expect.objectContaining({
        authorType: 'INSTRUCTOR',
        authorId: 'trainer-1',
        subjectType: 'CUSTOMER',
        subjectId: 'customer-1',
        direction: 'INSTRUCTOR_TO_CUSTOMER',
      }),
    ]);
  });

  it('expires only the side that did not write', () => {
    const rows = unwrittenReviews({
      ...session,
      reviews: [{ authorType: 'CUSTOMER' }],
    });
    expect(rows.map((row) => row.authorType)).toEqual(['INSTRUCTOR']);
  });

  it('makes nothing for a session with no trainer', () => {
    expect(unwrittenReviews({ ...session, instructorId: null })).toEqual([]);
  });
});
