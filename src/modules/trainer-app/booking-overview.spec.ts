import { bookingOverviews, countTabs } from './booking-overview';

const TODAY = new Date(Date.UTC(2026, 11, 24));
const row = (d: number, status: string, bookingId = 'b1') => ({
  bookingId,
  status,
  sessionDate: new Date(Date.UTC(2026, 11, d)),
  fromMinute: 420,
  toMinute: 480,
  durationMin: 60,
});
const only = (rows: ReturnType<typeof row>[]) =>
  bookingOverviews(rows, TODAY).get('b1')!;

describe('bookingOverviews', () => {
  it('speaks for the next session left, with the whole booking counted', () => {
    const { sessionCounts, overall } = only([
      row(20, 'COMPLETED'),
      row(28, 'ASSIGNED'),
      row(26, 'ASSIGNED'),
      row(22, 'CANCELLED_BY_CUSTOMER'),
    ]);
    expect(sessionCounts).toMatchObject({ pending: 2, completed: 1, cancelled: 1, total: 4 });
    expect(overall).toMatchObject({ bucket: 'confirmed', statusLabel: 'CONFIRMED' });
    expect(overall.slot.date).toBe('26-12-2026');
  });

  it('keeps the words of a session in progress', () => {
    const { overall } = only([row(20, 'COMPLETED'), row(24, 'IN_PROGRESS')]);
    expect(overall.statusLabel).toBe('IN PROGRESS');
  });

  it('is completed when delivered, though the last one was missed', () => {
    const { overall } = only([row(20, 'COMPLETED'), row(22, 'NO_SHOW_CUSTOMER')]);
    expect(overall).toMatchObject({ bucket: 'completed', statusLabel: 'COMPLETED' });
    expect(overall.slot.date).toBe('20-12-2026');
  });

  it('is cancelled only when every session was lost', () => {
    const { overall } = only([row(20, 'CANCELLED_BY_ADMIN'), row(22, 'NO_SHOW_CUSTOMER')]);
    expect(overall.bucket).toBe('cancelled');
  });

  it('keeps bookings apart', () => {
    const all = bookingOverviews(
      [row(20, 'COMPLETED'), row(20, 'ASSIGNED', 'b2')],
      TODAY,
    );
    expect(all.get('b1')!.sessionCounts.fullyCompleted).toBe(true);
    expect(all.get('b2')!.sessionCounts.fullyCompleted).toBe(false);
  });
});

it('counts bookings per tab, completed only when none is left', () => {
  const tabs = countTabs([
    row(1, 'COMPLETED', 'part'),
    row(2, 'ASSIGNED', 'part'),
    row(1, 'COMPLETED', 'done'),
    row(2, 'CANCELLED_BY_CUSTOMER', 'done'),
    row(1, 'NO_SHOW_TEACHER', 'lost'),
    row(1, 'RESCHEDULE_REQUESTED', 'moved'),
  ]);
  expect(tabs).toEqual({
    total: 4,
    pending: 1,
    confirmed: 1,
    upcoming: 1,
    completed: 1,
    cancelled: 2,
  });
});
