import { customerPaymentStatus, wasPaid } from '../booking/paid-status';
import { planAdminCancel, type CancellableBooking } from './admin-cancel.plan';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { refundable } from './refund-limit';
import { statusAfterRefunds, updateRefundStatus } from './refund-status';
import { shownStateOf } from './shown-payment-state';

const slabs = DEFAULT_SETTINGS.refundSlabs;

const booking = (
  paymentStatus: CancellableBooking['paymentStatus'],
  statuses: CancellableBooking['sessions'][number]['status'][],
  payable = 1652,
): CancellableBooking => ({
  payable,
  paymentStatus,
  sessions: statuses.map((status, index) => ({
    id: String(index + 1),
    status,
    sessionValue: 500,
    sessionDate: new Date('2026-12-30T00:00:00Z'),
    fromMinute: 600,
    checkIn: null,
  })),
});

const amounts = (...args: Parameters<typeof planAdminCancel>) =>
  planAdminCancel(...args).map((step) => step.amount);

describe('planAdminCancel', () => {
  it('gives back everything that was paid when every session is cancelled', () => {
    const all = booking('PAID', ['CONFIRMED', 'ASSIGNED', 'IN_PROGRESS']);
    expect(amounts(all, [], slabs)).toEqual([550.68, 550.66, 550.66]);
  });

  it('leaves out a completed, cancelled or missed session', () => {
    const part = booking('PAID', ['COMPLETED', 'ASSIGNED', 'NO_SHOW_CUSTOMER']);
    expect(amounts(part, [], slabs)).toEqual([550.66]);
  });

  it('goes on refunding after an earlier partial refund', () => {
    const part = booking('PARTIALLY_REFUNDED', [
      'CANCELLED_BY_CUSTOMER',
      'ASSIGNED',
      'ASSIGNED',
    ]);
    const earlier = [{ sessionId: '1', amount: 413.01 }];
    expect(amounts(part, earlier, slabs)).toEqual([550.66, 550.66]);
  });

  it('never passes what was paid', () => {
    const part = booking('PARTIALLY_REFUNDED', ['ASSIGNED', 'ASSIGNED', 'ASSIGNED']);
    const earlier = [{ sessionId: null, amount: 1000 }];
    expect(amounts(part, earlier, slabs)).toEqual([550.68, 101.32, 0]);
  });

  it('refunds nothing on an unpaid booking', () => {
    const open = booking('UNPAID', ['PENDING_PAYMENT', 'PENDING_PAYMENT']);
    expect(amounts(open, [], slabs)).toEqual([0, 0]);
  });
});

describe('refundable', () => {
  it('refunds a session once', () => {
    expect(refundable([{ sessionId: 'a', amount: 1 }], 'a', 944, 944)).toBe(0);
  });

  it('is exact to the paisa', () => {
    const earlier = [{ sessionId: 'a', amount: 0.1 }];
    expect(refundable(earlier, 'b', 0.3, 5)).toBe(0.2);
  });
});

describe('statusAfterRefunds', () => {
  it('follows what went back', () => {
    expect(statusAfterRefunds(944, 0)).toBe('PAID');
    expect(statusAfterRefunds(944, 800)).toBe('PARTIALLY_REFUNDED');
    expect(statusAfterRefunds(944, 944)).toBe('REFUNDED');
    expect(statusAfterRefunds(0, 0)).toBe('PAID');
  });
});

describe('who is told what', () => {
  it('keeps a refunded booking paid', () => {
    expect(wasPaid('REFUNDED')).toBe(true);
    expect(wasPaid('FAILED')).toBe(false);
    expect(customerPaymentStatus('PARTIALLY_REFUNDED')).toBe('PAID');
    expect(customerPaymentStatus('UNPAID')).toBe('UNPAID');
    // Paid too late and sent back: there never was a booking.
    expect(customerPaymentStatus('REFUNDED', true)).toBe('FAILED');
  });

  it('splits a captured payment by its booking', () => {
    expect(shownStateOf('CAPTURED', 'PAID')).toBe('CAPTURED');
    expect(shownStateOf('CAPTURED', 'REFUNDED')).toBe('REFUNDED');
    expect(shownStateOf('FAILED', 'REFUNDED')).toBe('FAILED');
  });
});

describe('updateRefundStatus of a booking paid too late', () => {
  const after = (refunded: number | null) => {
    const update = jest.fn();
    const tx = {
      booking: {
        findUniqueOrThrow: () => Promise.resolve({ payable: '944', paymentStatus: 'FAILED' }),
        update,
      },
      refund: { aggregate: () => Promise.resolve({ _sum: { amount: refunded } }) },
    };
    return updateRefundStatus(tx as never, 'booking-1').then((status) => ({ status, writes: update.mock.calls.length }));
  };

  it('is never paid while the gateway still has the money, or refused', async () => {
    await expect(after(null)).resolves.toEqual({ status: 'FAILED', writes: 0 });
  });

  it('is refunded once it went back', async () => {
    await expect(after(944)).resolves.toEqual({ status: 'REFUNDED', writes: 1 });
  });
});
