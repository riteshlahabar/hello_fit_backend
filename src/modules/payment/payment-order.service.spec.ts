import { PaymentOrderService } from './payment-order.service';
import { UnpaidBookingService } from './unpaid-booking.service';

// Everything injected is hand-made below; the real Prisma client does not load here.
jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

/** An unpaid booking of 944 whose payments are `rows`. */
function world(rows: Array<{ status: string }>) {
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
    create: jest.fn(() => Promise.resolve({ id: 'new' })),
  };
  const gateway = {
    name: 'RAZORPAY',
    publicKey: () => 'rzp_public',
    createOrder: jest.fn(() =>
      Promise.resolve({
        orderId: 'order_new',
        amount: 944,
        currency: 'INR',
        publicKey: 'rzp_public',
      }),
    ),
  };
  const service = new PaymentOrderService(
    repo as never,
    new UnpaidBookingService(repo as never),
    gateway as never,
  );
  return { gateway, open: () => service.createOrder('owner', 'b1') };
}

describe('PaymentOrderService', () => {
  it('answers an order already open with everything a new one has', async () => {
    const fresh = await world([]).open();
    const w = world([
      {
        id: 'old',
        status: 'CREATED',
        gatewayOrderId: 'order_old',
        amount: 944,
      } as never,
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

  it('opens no second order while the gateway holds the money', async () => {
    const w = world([{ status: 'AUTHORIZED' }]);
    await expect(w.open()).rejects.toMatchObject({
      status: 409,
      response: { code: 'PAYMENT_PENDING' },
    });
    expect(w.gateway.createOrder).not.toHaveBeenCalled();
  });
});
