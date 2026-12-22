import { bookingsStillToAnswer } from './answers-due.rules';

const row = (bookingId: string, questionId: string) => ({ bookingId, questionId });
const due = (after: string[], rows: ReturnType<typeof row>[]) => [
  ...bookingsStillToAnswer(after, rows),
];

describe('bookingsStillToAnswer', () => {
  it('is due while any after-booking question is unanswered', () => {
    expect(due(['x', 'y'], [row('b', 'before')])).toEqual(['b']);
    expect(due(['x', 'y'], [row('b', 'before'), row('b', 'x')])).toEqual(['b']);
  });

  it('is not due once every one is answered', () => {
    expect(due(['x', 'y'], [row('b', 'x'), row('b', 'y')])).toEqual([]);
  });

  it('leaves out a booking that was asked nothing, and asks nothing when none is active', () => {
    expect(due(['x'], [])).toEqual([]);
    expect(due([], [row('b', 'before')])).toEqual([]);
  });

  it('judges each booking on its own answers', () => {
    expect(due(['x'], [row('a', 'x'), row('b', 'before')])).toEqual(['b']);
  });
});
