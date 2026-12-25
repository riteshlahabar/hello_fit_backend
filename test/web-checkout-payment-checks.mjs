/** Order, forged signature and verified payment, for `smoke-web-checkout.mjs`. Returns the booking. */
import { createHmac } from 'node:crypto';

const sign = (payload) => createHmac('sha256', 'hellofit-development-only').update(payload).digest('hex');

export async function checkPayment(s, { service, fixture, tomorrow }) {
  s.section('payment is settled server-side, never by the browser');

  const booked = await s.cleanup(async (db) => {
    const booking = await db.booking.create({
      data: {
        code: `HF-WEBCO-${Date.now().toString().slice(-6)}`,
        customerId: fixture.profileId,
        serviceId: service.id,
        addressId: fixture.inArea,
        grossAmount: service.basePrice,
        payable: service.basePrice,
        paymentStatus: 'UNPAID',
        source: 'WEBSITE',
      },
    });

    await db.bookingSession.create({
      data: {
        bookingId: booking.id,
        serviceId: service.id,
        addressId: fixture.inArea,
        sessionDate: new Date(`${tomorrow}T00:00:00.000Z`),
        fromMinute: 600,
        toMinute: 660,
        durationMin: 60,
        sessionValue: service.basePrice,
        status: 'PENDING_PAYMENT',
      },
    });

    return { id: booking.id, code: booking.code };
  });

  const order = await s.call('POST', '/app/customer/payments/order', { bookingId: booked.id }, 201, 'customer');

  s.check('an order is opened', typeof order?.data?.orderId, 'string');
  s.check('for the booking amount', Number(order?.data?.amount), Number(service.basePrice));
  s.check('with the key the browser needs', typeof order?.data?.publicKey, 'string');
  s.check('and the gateway named', typeof order?.data?.gateway, 'string');

  // Idempotent: the page may re-open checkout without stacking orders.
  const again = await s.call('POST', '/app/customer/payments/order', { bookingId: booked.id }, 201, 'customer');
  s.check('re-ordering returns the same order', again?.data?.orderId, order?.data?.orderId);

  const forged = await s.call(
    'POST',
    '/app/customer/payments/verify',
    {
      bookingId: booked.id,
      gatewayOrderId: order.data.orderId,
      gatewayPaymentId: 'pay_forged',
      signature: 'definitely-not-a-signature',
    },
    400,
    'customer',
  );
  s.check('a forged signature is refused', s.errorCode(forged), 'VALIDATION_FAILED');

  const stillUnpaid = await s.call('GET', `/app/customer/bookings/${booked.id}`, undefined, 200, 'customer');
  s.check('and the booking stays unpaid', stillUnpaid?.data?.paymentStatus, 'UNPAID');

  if (order?.data?.gateway === 'MANUAL') {
    const paymentId = 'pay_dev_web_smoke';
    await s.call(
      'POST',
      '/app/customer/payments/verify',
      {
        bookingId: booked.id,
        gatewayOrderId: order.data.orderId,
        gatewayPaymentId: paymentId,
        signature: sign(`${order.data.orderId}|${paymentId}`),
        idempotencyKey: `web-${paymentId}`,
      },
      201,
      'customer',
    );

    const paid = await s.call('GET', `/app/customer/bookings/${booked.id}`, undefined, 200, 'customer');
    s.check('a verified payment confirms the booking', paid?.data?.paymentStatus, 'PAID');
  } else {
    console.log(`note: gateway is ${order?.data?.gateway} — the signed happy path was skipped`);
  }

  return booked;
}
