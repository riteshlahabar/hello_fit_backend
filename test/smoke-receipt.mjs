/**
 * The PDF receipt, `GET /app/customer/invoices/:bookingId/pdf` (24-12-2026).
 *
 *   npm run smoke:receipt
 *
 * Bookings are made, paid and cancelled through the real routes, then every
 * figure printed is compared with the row in the database. Who may open one
 * matters as much: the file has a name and a payment on it.
 */
import { randomUUID } from 'node:crypto';
import { fetchReceipt, inr, receiptText } from './receipt-pdf.mjs';
import { securityWorld } from './security-world.mjs';

const { s, db, w, stamp, coupon, pkg, signIn, book, settle, cancel, remove } = await securityWorld();
const addon = await db.addon.create({ data: { name: `Mat ${stamp}`, price: 150, applicableServiceIds: [] } });
const mine = s.getToken('customer');

const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }).replaceAll('/', '-');

/** The receipt's text, after checking the figures every receipt has. */
async function checked(bookingId) {
  const { status, body } = await fetchReceipt(bookingId, mine);
  s.check('200', status, 200);
  const { text, pages } = receiptText(body);
  const row = await db.booking.findUnique({
    where: { id: bookingId },
    include: { invoices: true, payments: true, customer: true, service: true, package: true, sessions: { include: { instructor: true } } },
  });
  const [invoice] = row.invoices;
  const has = (label, words) => s.check(`${row.code} ${label}: ${words}`, text.includes(words), true);

  has('number', `No. ${invoice.invoiceNo}`);
  has('date', `Date ${today}`);
  has('code', row.code);
  has('customer', row.customer.name);
  const trainer = row.sessions[0].instructor?.name;
  if (trainer) has('trainer', trainer);
  else s.check('no trainer yet, no line', text.includes('Trainer'), false);
  has('base', [row.service.name, row.package?.name, inr(row.grossAmount)].filter(Boolean).join(' '));
  has('taxable', `Taxable value ${inr(invoice.taxableValue)}`);
  for (const part of invoice.taxBreakup) has('tax', `${part.type} ${part.percent}% ${inr(part.amount)}`);
  has('total', `Total ${inr(invoice.total)}`);
  has('reference', row.payments[0].gatewayPaymentId);
  s.check('one page', pages, 1);
  return { text, row, has };
}

try {
  s.section('a single session');
  const one = await book();
  const list = async (id) =>
    (await s.call('GET', '/app/customer/bookings', undefined, 200, 'customer')).data.find((b) => b.id === id)?.invoices.length;
  s.check('unpaid: no receipt offered', await list(one.id), 0);
  s.check('unpaid: no receipt', (await fetchReceipt(one.id, mine)).status, 404);
  await settle(one.id);
  await db.bookingSession.updateMany({ where: { bookingId: one.id }, data: { instructorId: w.trainerId } });
  s.check('paid: receipt offered', await list(one.id), 1);
  const single = await checked(one.id);
  single.has('sessions', '1 session');
  for (const absent of ['Discount', 'Add-ons', 'Travel', 'Wallet used', 'Refunds', '0000 0000', 'Turnkey']) {
    s.check(`no "${absent}"`, single.text.includes(absent), false);
  }

  s.section('add-on and coupon');
  const extras = await book({ addonIds: [addon.id], couponCode: coupon.code });
  await settle(extras.id);
  const full = await checked(extras.id);
  full.has('add-ons', `Add-ons ${addon.name} ${inr(150)} ${inr(full.row.addonAmount)}`);
  full.has('coupon', `Discount (coupon ${coupon.code}) -${inr(full.row.discount)}`);

  s.section('a package, then one session refunded');
  const pack = await book({ packageId: pkg.id, weekdays: [1, 3, 5] });
  await settle(pack.id);
  const before = await checked(pack.id);
  before.has('sessions', '3 sessions');
  await cancel(pack.sessions[0].id);
  const after = await checked(pack.id);
  const [refund] = await db.refund.findMany({ where: { bookingId: pack.id } });
  s.check('partly refunded', Number(refund.amount) > 0 && Number(refund.amount) < Number(pack.payable), true);
  after.has('refund', `Refunded · HelloFit wallet ${today} ${inr(refund.amount)}`);

  // `checked` reads the reference again: a refund must not hide the payment.
  await db.booking.update({ where: { id: pack.id }, data: { paymentStatus: 'PARTIALLY_REFUNDED' } });
  await db.payment.updateMany({ where: { bookingId: pack.id }, data: { status: 'REFUNDED' } });
  await checked(pack.id);

  s.section('the file');
  const { headers, body } = await fetchReceipt(one.id, mine);
  s.check('type', headers.get('content-type'), 'application/pdf');
  s.check('never cached', headers.get('cache-control'), 'no-store, private');
  s.check('name', headers.get('content-disposition'),
    `attachment; filename="HelloFit-receipt-${single.row.invoices[0].invoiceNo.replaceAll('/', '-')}.pdf"`);
  s.check('small', body.length < 100_000, true);

  s.section('nobody else');
  s.check('signed out', (await fetchReceipt(one.id)).status, 401);
  s.check('unknown booking', (await fetchReceipt(randomUUID(), mine)).status, 404);
  s.check('not an id', (await fetchReceipt('1', mine)).status, 400);
  await signIn('instructor', w.mobile);
  // A trainer's login is a customer's too, so it is turned away as a stranger.
  s.check('its own trainer', (await fetchReceipt(one.id, s.getToken('instructor'))).status, 404);
  await s.loginCustomer();
  s.check('another customer', (await fetchReceipt(one.id, s.getToken('customer'))).status, 404);

  s.section('rate limit');
  let last = 0;
  for (let i = 0; i < 21 && last !== 429; i += 1) last = (await fetchReceipt(one.id, mine)).status;
  s.check('too many in a minute', last, 429);
} finally {
  await remove(async () => {
    await db.bookingAddon.deleteMany({ where: { addonId: addon.id } });
    await db.addon.delete({ where: { id: addon.id } });
  });
}
s.done();
