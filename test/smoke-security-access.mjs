/**
 * Doors that were open (24-12-2026): one rate limit for everybody, private
 * files behind `public/..%2F`, a stranger hiding a review, the second webhook
 * of a payment dropped, and what every response says about the server.
 *
 *   npm run smoke:security-access
 *
 * It answers to `STORAGE_ROOT` as the server sees it — run both from the same
 * folder, or with the same variable.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { BASE } from './smoke-harness.mjs';
import { securityWorld } from './security-world.mjs';

const { s, db, w, ask, book, signIn, remove } = await securityWorld();
const at = new URL(BASE);
const root = `${process.env.STORAGE_ROOT ?? 'storage'}`;
const folder = randomUUID();
const stranger = `8${String(Date.now()).slice(-9)}`;

/** `fetch` tidies `..` out of a URL before sending it; this does not. */
const raw = (path) => new Promise((done, fail) => {
  http.get({ host: at.hostname, port: at.port, path: `${at.pathname}/files/${path}` }, (res) => {
    let body = '';
    res.on('data', (part) => { body += part; });
    res.on('end', () => done({ status: res.statusCode, body, headers: res.headers }));
  }).on('error', fail);
});

/** What Nginx sends on: whatever the client claimed, then the real address. */
const visit = async (claimed, real) => (await fetch(`${BASE}/auth/mobile/check`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-forwarded-for': `${claimed}, ${real}` },
  body: JSON.stringify({ mobile: stranger }),
})).status;

const webhook = (body, id) => {
  const text = JSON.stringify(body);
  return ask('/webhooks/razorpay', body, 'none', 'POST', {
    'x-razorpay-signature': createHmac('sha256', 'hellofit-development-only').update(text).digest('hex'),
    ...(id ? { 'x-razorpay-event-id': id } : {}),
  });
};

let strangerId;
let gatewayPaymentId;

try {
  s.section('each visitor has a limit of their own');
  const net = `203.0.${Math.floor(Math.random() * 250)}`;
  const same = [];
  for (let n = 0; n < 12; n += 1) same.push(await visit(`10.0.0.${n}`, `${net}.7`));
  s.check('a made-up address changes nothing', same.filter((x) => x === 429).length, 2);
  s.check('somebody else is not affected', await visit('10.0.0.1', `${net}.8`), 200);

  s.section('private files');
  for (const dir of [`instructors/${folder}/pan`, `public/instructors/${folder}/photo`]) mkdirSync(`${root}/${dir}`, { recursive: true });
  writeFileSync(`${root}/instructors/${folder}/pan/a.pdf`, 'PRIVATE');
  writeFileSync(`${root}/public/instructors/${folder}/photo/b.png`, 'PHOTO');
  const secret = `instructors/${folder}/pan/a.pdf`;
  for (const path of [
    secret, `public/..%2F${secret}`, `public/../${secret}`, `public/%2e%2e/${secret}`, `public/..%5C${secret.replaceAll('/', '%5C')}`,
    `public%2F..%2F${secret}`, `public/x/..%2F..%2F${secret}`, `public/%252e%252e%252F${secret}`, `public//../${secret}`, `public/.%2F..%2F${secret}`,
  ]) {
    const got = await raw(path);
    s.check(path.slice(0, 24), [got.status, got.body.includes('PRIVATE')], [403, false]);
  }
  const photo = await raw(`public/instructors/${folder}/photo/b.png`);
  s.check('a profile photo is still public', [photo.status, photo.body, photo.headers['content-type']], [200, 'PHOTO', 'image/png']);
  s.check('and loads on another origin', photo.headers['cross-origin-resource-policy'], undefined);

  s.section('what a response says');
  const { headers } = await raw('public/none.png');
  s.check('not what it runs on', headers['x-powered-by'], undefined);
  s.check('and how to treat it', ['x-content-type-options', 'x-frame-options', 'content-security-policy', 'referrer-policy'].map((h) => headers[h]),
    ['nosniff', 'SAMEORIGIN', "frame-ancestors 'self'", 'no-referrer']);

  s.section('a reported review stays until an admin decides');
  const review = await db.review.create({
    data: {
      sessionId: w.sessionIds[0], bookingId: w.bookingId, authorType: 'CUSTOMER', authorId: w.customerId, subjectType: 'INSTRUCTOR',
      subjectId: w.trainerId, direction: 'CUSTOMER_TO_INSTRUCTOR', overallRating: 4, comment: 'security smoke', state: 'PUBLISHED', publishedAt: new Date(),
    },
  });
  const shown = async () => (await s.call('GET', `/instructors/${w.trainerId}/reviews`, undefined, 200, 'none'))?.data?.reviews?.length;
  strangerId = await signIn('stranger', stranger);
  const report = () => ask(`/app/customer/reviews/${review.id}/report`, { reason: 'security smoke' }, 'stranger');
  s.check('the report is taken', (await report()).status, 201);
  s.check('the review is still there', await shown(), 1);
  await s.withAdmin(async () => {
    const queued = async () => (await s.call('GET', '/admin/reviews/moderation-queue'))?.data?.find((r) => r.id === review.id);
    const row = await queued();
    s.check('it is in the queue, with the reason', [row?.flagReason, row?.reports?.length], ['Reported: security smoke', 1]);
    s.check('approving keeps it', (await ask(`/admin/reviews/${review.id}/approve`, { reason: 'security smoke' }, 'admin')).data?.published, true);
    s.check('shown, and out of the queue', [await shown(), await queued()], [1, undefined]);
    await report();
    await ask(`/admin/reviews/${review.id}/hide`, { reason: 'security smoke' }, 'admin');
    s.check('hiding takes it down', [await shown(), await queued()], [0, undefined]);
  });

  s.section('authorized, then captured');
  const order = (await ask('/app/customer/payments/order', { bookingId: (await book()).id })).data;
  gatewayPaymentId = `pay_smoke_${folder.slice(0, 8)}`;
  const event = (type) => ({ event: type, payload: { payment: { entity: { id: gatewayPaymentId, order_id: order.orderId } } } });
  const state = async () => (await db.payment.findUnique({ where: { id: order.paymentId } })).status;
  s.check('authorized', (await webhook(event('payment.authorized'))).data?.duplicate, false);
  s.check('captured is not a repeat of it', [(await webhook(event('payment.captured'))).data?.duplicate, await state()], [false, 'CAPTURED']);
  s.check('captured again is', (await webhook(event('payment.captured'))).data?.duplicate, true);
  s.check('Razorpay\'s own id decides when sent', [(await webhook(event('payment.captured'), `evt_${folder}`)).data?.duplicate, (await webhook(event('payment.captured'), `evt_${folder}`)).data?.duplicate], [false, true]);
  s.check('a wrong signature is refused', (await ask('/webhooks/razorpay', event('payment.captured'), 'none', 'POST', { 'x-razorpay-signature': 'no' })).status, 400);
} finally {
  for (const dir of [`instructors/${folder}`, `public/instructors/${folder}`]) rmSync(`${root}/${dir}`, { recursive: true, force: true });
  await remove(async () => {
    await db.webhookEvent.deleteMany({ where: { OR: [{ eventId: { contains: gatewayPaymentId ?? folder } }, { eventId: `evt_${folder}` }] } });
    await db.reviewReport.deleteMany({ where: { review: { bookingId: w.bookingId } } });
    await db.review.deleteMany({ where: { bookingId: w.bookingId } });
    await db.ratingAggregate.deleteMany({ where: { subjectId: w.trainerId } });
    await db.otpRequest.deleteMany({ where: { mobile: stranger } });
    if (strangerId) {
      await db.refreshToken.deleteMany({ where: { userId: strangerId } });
      await db.customerProfile.deleteMany({ where: { userId: strangerId } });
      await db.user.deleteMany({ where: { id: strangerId } });
    }
  });
}

s.done();
