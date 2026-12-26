import { ConflictException } from '@nestjs/common';
import { BookingReviveService } from './booking-revive.service';
import { HOLD_RAN_OUT } from './late-payment';

jest.mock('./booking-slot-check.service', () => ({
  BookingSlotCheckService: class {},
}));

const session = (id: string, over = {}) => ({
  id,
  status: 'CANCELLED_BY_ADMIN',
  cancelReason: HOLD_RAN_OUT,
  instructorId: 'trainer-1',
  sessionDate: new Date('2099-01-05T00:00:00Z'),
  fromMinute: 600,
  toMinute: 660,
  ...over,
});

function world(over = {}, check: () => Promise<void> = () => Promise.resolve()) {
  const booking = {
    id: 'booking-1',
    serviceId: 'service-1',
    addressId: 'address-1',
    paymentStatus: 'FAILED',
    deletedAt: null,
    sessions: [session('1'), session('2')],
    ...over,
  };
  const tx = {
    booking: {
      findUniqueOrThrow: jest.fn(() => Promise.resolve(booking)),
      update: jest.fn(),
    },
    bookingSession: { updateMany: jest.fn() },
    bookingStatusHistory: { createMany: jest.fn() },
  };
  const slotCheck = { assertTeacherFree: jest.fn(check) };
  const service = new BookingReviveService(slotCheck as never);
  return { tx, slotCheck, revive: () => service.revive(tx as never, 'booking-1') };
}

describe('BookingReviveService', () => {
  it('holds every session again when the trainer is free', async () => {
    const w = world();
    await expect(w.revive()).resolves.toBe('REVIVED');
    expect(w.tx.bookingSession.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['1', '2'] } },
      data: { status: 'PENDING_PAYMENT', cancelReason: null },
    });
  });

  it('asks for each trainer once, always in the same order', async () => {
    const w = world({
      sessions: [session('1', { instructorId: 'b' }), session('2', { instructorId: 'a' }), session('3', { instructorId: 'b' })],
    });
    await w.revive();
    const asked = w.slotCheck.assertTeacherFree.mock.calls as unknown as Array<[unknown, { instructorId: string }]>;
    expect(asked.map((call) => call[1].instructorId)).toEqual(['a', 'b']);
  });

  it('changes nothing when a time is taken or has passed', async () => {
    const taken = world({}, () => Promise.reject(new ConflictException()));
    const passed = world({
      sessions: [session('1'), session('2', { sessionDate: new Date('2020-01-01T00:00:00Z') })],
    });
    for (const w of [taken, passed]) {
      await expect(w.revive()).resolves.toBe('TAKEN');
      expect(w.tx.bookingSession.updateMany).not.toHaveBeenCalled();
    }
  });

  it('does not take a database fault for an answer', async () => {
    const w = world({}, () => Promise.reject(new Error('connection lost')));
    await expect(w.revive()).rejects.toThrow('connection lost');
  });

  it.each([
    ['unpaid, cancelled by an admin', { paymentStatus: 'UNPAID' }],
    ['deleted', { deletedAt: new Date() }],
    ['one session cancelled by the customer', { sessions: [session('1'), session('2', { status: 'CANCELLED_BY_CUSTOMER' })] }],
    ['one cancelled by an admin', { sessions: [session('1'), session('2', { cancelReason: 'The trainer is ill' })] }],
  ])('leaves one ended on purpose: %s', async (_label, over) => {
    const w = world(over);
    await expect(w.revive()).resolves.toBe('CANCELLED');
    expect(w.slotCheck.assertTeacherFree).not.toHaveBeenCalled();
  });
});
