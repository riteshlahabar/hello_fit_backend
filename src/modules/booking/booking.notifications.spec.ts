import { Logger } from '@nestjs/common';
import { DEFAULT_COPY } from '../notification/default-copy';
import { render } from '../notification/render';
import { BookingNotifications } from './booking.notifications';

// Everything injected is hand-made below; the real Prisma client does not load here.
jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const BOOKING = { bookingCode: 'HF-1', customerId: 'c1', payable: 944, isReleased: false };

function world() {
  const emit = jest.fn();
  const forBooking = jest.fn().mockResolvedValue(BOOKING);
  const notifier = new BookingNotifications(
    { emit } as never,
    { forBooking } as never,
  );
  return { emit, forBooking, notifier };
}

describe('BookingNotifications', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('tells the customer of a payment', async () => {
    const w = world();
    await w.notifier.confirmed('b1', 'INV-1');
    expect(w.emit).toHaveBeenCalledWith(
      'booking.confirmed',
      expect.objectContaining({ customer: { customerId: 'c1' } }),
    );
  });

  it.each([
    [false, 'Your slot is still held, so you can try again.'],
    [true, 'Your slot has been released.'],
  ])('a failed payment, slot released: %s', async (isReleased, slot) => {
    const w = world();
    w.forBooking.mockResolvedValue({ ...BOOKING, isReleased });
    await w.notifier.paymentFailed('b1', 'It failed.');
    const [eventKey, { data }] = w.emit.mock.calls[0];
    const said = render(DEFAULT_COPY[eventKey].CUSTOMER!.body, data);
    expect(said.text).toBe(`We could not confirm booking HF-1. It failed. ${slot}`);
    expect(said.missing).toEqual([]);
  });

  it('never fails a booking when the news cannot be written', async () => {
    const w = world();
    w.emit.mockRejectedValue(new Error('no table'));
    await expect(w.notifier.created('b1', 15)).resolves.toBeUndefined();
    w.forBooking.mockRejectedValue(new Error('no database'));
    await expect(w.notifier.created('b1', 15)).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalledTimes(2);
  });

  it('never fails a settled payment when the news cannot be written', async () => {
    const w = world();
    w.emit.mockRejectedValue(new Error('no table'));
    await expect(w.notifier.confirmed('b1', null)).resolves.toBeUndefined();
    await expect(w.notifier.paymentFailed('b1', 'x')).resolves.toBeUndefined();
    w.forBooking.mockRejectedValue(new Error('no database'));
    await expect(w.notifier.confirmed('b1', null)).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalledTimes(3);
  });
});
