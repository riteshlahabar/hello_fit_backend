/** Booking a chosen start and settling it, for `smoke-web-booking-flow.mjs`. Returns the create response. */
import { day } from './smoke-harness.mjs';

export async function checkBookAndPay(s, { made, extra, address, slots, bookingIds }) {
  s.section('a customer-chosen start time books');

  const chosen = slots.find((o) => o.fromMinute === 9 * 60) ?? slots[0];

  const created = await s.call('POST', '/app/customer/bookings', {
    serviceId: made.serviceId,
    packageId: extra.packageId,
    addressId: address?.data?.id,
    instructorId: made.providerId,
    sessionDate: day(2),
    fromMinute: chosen.fromMinute,
    toMinute: chosen.toMinute,
    source: 'WEBSITE',
    preferences: { goal: 'Improve flexibility', level: 'Beginner' },
  }, 201, 'customer');

  bookingIds.push(created?.data?.id);
  s.check('the booking holds the slot', created?.data?.paymentStatus, 'UNPAID');
  s.check('priced at the package rate', Number(created?.data?.payable) > 0, true);

  s.section('the development gateway settles it — "make payment not work"');

  const order = await s.call('POST', '/app/customer/payments/order', {
    bookingId: created?.data?.id,
  }, 201, 'customer');

  s.check('no credentials, so the development gateway answers', order?.data?.gateway, 'MANUAL');
  s.check('and its key is the placeholder the real sheet rejects', order?.data?.publicKey, 'dev_key');

  const settled = await s.call('POST', '/app/customer/payments/dev-settle', {
    bookingId: created?.data?.id,
  }, 201, 'customer');
  s.check('the payment is captured', settled?.data?.status, 'CAPTURED');

  const paid = await s.call(
    'GET', `/app/customer/bookings/${created?.data?.id}`, undefined, 200, 'customer',
  );
  s.check('the booking is paid', paid?.data?.paymentStatus, 'PAID');

  // A double click cannot pay twice: the booking is no longer unpaid, so the
  // order step refuses before any signing happens.
  const again = await s.call('POST', '/app/customer/payments/dev-settle', {
    bookingId: created?.data?.id,
  }, 409, 'customer');
  s.check('a settled booking cannot be settled again', s.errorCode(again), 'DUPLICATE_RESOURCE');

  return created;
}
