import type { GatewayPaymentDetails } from './gateway/payment-gateway';
import { orderIdempotencyKey } from './idempotency-key';
import { PaymentVerifyService } from './payment-verify.service';

// Everything injected is hand-made below; the real Prisma client does not load here.
jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./payment-settlement.service', () => ({
  PaymentSettlementService: class {},
}));
jest.mock('../booking/booking.notifications', () => ({
  BookingNotifications: class {},
}));

const REPORT = {
  bookingId: 'booking-1',
  gatewayOrderId: 'order_1',
  gatewayPaymentId: 'pay_1',
  signature: 'signed',
  idempotencyKey: 'key-1',
};
const STORED_KEY = orderIdempotencyKey('order_1', 'key-1');

/** The service over one payment row held in memory, and a gateway that says `answer`. */
function world(answer: Partial<GatewayPaymentDetails>, row = {}) {
  const payment: Record<string, unknown> = {
    id: 'payment-1',
    status: 'CREATED',
    ...row,
  };
  const late: { refund: object | null } = { refund: null };
  const repo = {
    findLateRefund: jest.fn(() => Promise.resolve(late.refund)),
    findReplay: jest.fn((customerId: string, _booking: string, key: string) =>
      Promise.resolve(
        customerId === 'owner' && payment.idempotencyKey === key
          ? payment
          : null,
      ),
    ),
    findByOrder: jest.fn(() => Promise.resolve({ ...payment })),
    record: jest.fn((_id: string, unless: string[], data: object) => {
      if (unless.includes(payment.status as string))
        return Promise.resolve(false);
      Object.assign(payment, data);
      return Promise.resolve(true);
    }),
  };
  const unpaid = {
    requirePayable: jest.fn((customerId: string, id: string) =>
      customerId === 'owner'
        ? Promise.resolve({ id })
        : Promise.reject(new Error('Booking not found')),
    ),
  };
  const settlement = {
    settle: jest.fn(() => Promise.resolve({ status: 'CAPTURED' })),
  };
  const notifier = { paymentFailed: jest.fn(() => Promise.resolve()) };
  const gateway = {
    verifyPayment: jest.fn(() =>
      Promise.resolve({
        paymentId: 'pay_1',
        orderId: 'order_1',
        amount: 944,
        raw: {},
        ...answer,
      }),
    ),
  };
  const service = new PaymentVerifyService(
    repo as never,
    unpaid as never,
    settlement as never,
    notifier as never,
    gateway as never,
  );
  return { service, payment, late, settlement, notifier, gateway };
}

describe('PaymentVerifyService', () => {
  it('settles a captured payment', async () => {
    const w = world({ status: 'CAPTURED' });
    await w.service.verifyPayment('owner', REPORT);
    expect(w.settlement.settle).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: 'payment-1',
        idempotencyKey: STORED_KEY,
      }),
    );
  });

  it('does not settle a payment that is only authorised', async () => {
    const w = world({ status: 'AUTHORIZED' });
    await expect(
      w.service.verifyPayment('owner', REPORT),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'PAYMENT_PENDING' },
    });
    expect(w.settlement.settle).not.toHaveBeenCalled();
    expect(w.payment).toMatchObject({
      status: 'AUTHORIZED',
      gatewayPaymentId: 'pay_1',
    });
    expect(w.payment.idempotencyKey).toBeUndefined();
  });

  it('asks the gateway again for an authorised one, whatever key it is sent with', async () => {
    const w = world(
      { status: 'CAPTURED' },
      { status: 'AUTHORIZED', idempotencyKey: STORED_KEY },
    );
    await w.service.verifyPayment('owner', REPORT);
    expect(w.settlement.settle).toHaveBeenCalledTimes(1);
  });

  it('marks a wrong signature failed, without keeping the id it claimed', async () => {
    const w = world({ status: 'FAILED', refusal: 'bad signature' });
    await expect(
      w.service.verifyPayment('owner', REPORT),
    ).rejects.toMatchObject({ status: 400 });
    expect(w.payment).toMatchObject({
      status: 'FAILED',
      failureReason: 'bad signature',
    });
    expect(w.payment.gatewayPaymentId).toBeUndefined();
    expect(w.notifier.paymentFailed).toHaveBeenCalledTimes(1);
  });

  it('refuses a repeated failed verify again, and tells the customer once', async () => {
    const w = world({ status: 'FAILED', refusal: 'bad signature' });
    for (let n = 0; n < 2; n += 1) {
      await expect(
        w.service.verifyPayment('owner', REPORT),
      ).rejects.toMatchObject({ status: 400 });
    }
    expect(w.gateway.verifyPayment).toHaveBeenCalledTimes(1);
    expect(w.notifier.paymentFailed).toHaveBeenCalledTimes(1);
  });

  it.each(['CAPTURED', 'AUTHORIZED'])(
    'a wrong signature cannot undo %s',
    async (status) => {
      const w = world({ status: 'FAILED', refusal: 'bad signature' });
      // The webhook lands while the verify is still asking.
      w.gateway.verifyPayment.mockImplementationOnce(() => {
        w.payment.status = status;
        return Promise.resolve({ status: 'FAILED', refusal: 'no' } as never);
      });
      await expect(
        w.service.verifyPayment('owner', REPORT),
      ).rejects.toMatchObject({ status: 400 });
      expect(w.payment.status).toBe(status);
      expect(w.notifier.paymentFailed).not.toHaveBeenCalled();
    },
  );

  it('says the money goes back when it came too late, a repeat too', async () => {
    const w = world({ status: 'CAPTURED' });
    w.settlement.settle.mockImplementationOnce(() => {
      Object.assign(w.payment, { status: 'CAPTURED', idempotencyKey: STORED_KEY });
      w.late.refund = { slabApplied: 'PAID_AFTER_HOLD', amount: '944' };
      return Promise.resolve({ status: 'CAPTURED', refunded: true });
    });
    for (let n = 0; n < 2; n += 1) {
      await expect(
        w.service.verifyPayment('owner', REPORT),
      ).rejects.toMatchObject({
        status: 409,
        response: {
          code: 'PAYMENT_REFUNDED',
          message: expect.stringContaining('₹944.00 will be sent back'),
        },
      });
    }
    expect(w.settlement.settle).toHaveBeenCalledTimes(1);
  });

  it("does not answer for another customer's key", async () => {
    const w = world(
      { status: 'CAPTURED' },
      { status: 'CAPTURED', idempotencyKey: STORED_KEY },
    );
    await expect(
      w.service.verifyPayment('owner', REPORT),
    ).resolves.toMatchObject({ replayed: true });
    await expect(w.service.verifyPayment('other', REPORT)).rejects.toThrow(
      'Booking not found',
    );
  });
});
