import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { PaymentOrderService } from './payment-order.service';
import { UnpaidBookingService } from './unpaid-booking.service';

// Everything injected is hand-made below; the real Prisma client does not load here.
jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

interface Row {
  id?: string;
  status: string;
  gatewayOrderId?: string | null;
  amount?: number;
}

/** An unpaid booking of 944 whose payments are `rows`. */
function world(rows: Row[]) {
  const repo = {
    findCustomerBooking: () =>
      Promise.resolve({
        id: 'b1',
        code: 'HF-000001',
        payable: 944,
        paymentStatus: 'UNPAID',
      }),
    findLatest: (_id: string, status: string) =>
      Promise.resolve(rows.find((row) => row.status === status) ?? null),
  };
  const openings = {
    claim: jest.fn((_id: string, fresh: { amount: number }) => {
      const found = rows.find((row) => row.status === 'CREATED');
      if (found) return Promise.resolve({ ...found, isMine: false });
      const made = { id: 'new', status: 'CREATED', gatewayOrderId: null, ...fresh };
      rows.push(made);
      return Promise.resolve({ ...made, isMine: true });
    }),
    opened: jest.fn((_opening: unknown, gatewayOrderId: string) => {
      rows.find((row) => row.status === 'CREATED')!.gatewayOrderId = gatewayOrderId;
      return Promise.resolve(true);
    }),
    abandon: jest.fn(() => {
      rows.length = 0;
      return Promise.resolve();
    }),
  };
  const gateway = {
    name: 'RAZORPAY',
    publicKey: () => 'rzp_public',
    createOrder: jest.fn(() =>
      Promise.resolve({ orderId: 'order_new', amount: 944, currency: 'INR' }),
    ),
  };
  const service = new PaymentOrderService(
    openings as never,
    new UnpaidBookingService(repo as never),
    { get: () => DEFAULT_SETTINGS.payment } as never,
    gateway as never,
  );
  return { gateway, openings, open: () => service.createOrder('owner', 'b1') };
}

describe('PaymentOrderService', () => {
  it('answers an order already open with everything a new one has', async () => {
    const fresh = await world([]).open();
    const w = world([
      { id: 'old', status: 'CREATED', gatewayOrderId: 'order_old', amount: 944 },
    ]);
    const again = await w.open();

    expect(again).toMatchObject({
      orderId: 'order_old',
      publicKey: 'rzp_public',
    });
    expect(Object.keys(again).sort((a, b) => a.localeCompare(b))).toEqual(
      Object.keys(fresh).sort((a, b) => a.localeCompare(b)),
    );
    expect(w.gateway.createOrder).not.toHaveBeenCalled();
  });

  it('opens one order for two requests in the same moment', async () => {
    const w = world([]);
    const [first, second] = await Promise.all([w.open(), w.open()]);
    expect(second).toEqual(first);
    expect(w.gateway.createOrder).toHaveBeenCalledTimes(1);
  });

  it('leaves nothing behind when the gateway opens none', async () => {
    const w = world([]);
    w.gateway.createOrder.mockRejectedValueOnce(new Error('down'));
    await expect(w.open()).rejects.toThrow('down');
    await expect(w.open()).resolves.toMatchObject({ orderId: 'order_new' });
  });

  it('gives the order of whoever took a slow opening over', async () => {
    const w = world([]);
    w.openings.opened.mockImplementationOnce(() => Promise.resolve(false));
    const waiting = w.open();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await w.openings.opened(null, 'order_theirs');
    await expect(waiting).resolves.toMatchObject({ orderId: 'order_theirs' });
  });

  it('opens no second order while the gateway holds the money', async () => {
    const w = world([{ status: 'AUTHORIZED' }]);
    await expect(w.open()).rejects.toMatchObject({
      status: 409,
      response: { code: 'PAYMENT_PENDING' },
    });
    expect(w.gateway.createOrder).not.toHaveBeenCalled();
  });
});
