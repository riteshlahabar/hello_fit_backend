/**
 * End-to-end smoke test for notifications, against the real server and
 * database.
 *
 * What it proves: a real domain action (an admin rejecting a KYC document)
 * fans out according to the spec chapter-9 matrix, the outbox is rendered and
 * dispatched, the in-app row appears with an unread badge, the teacher can read
 * it, and the admin can see what was sent.
 *
 * Push/SMS/email use the logging stand-ins here — there is no Firebase
 * service-account key in development — so "sent" proves the outbox lifecycle
 * and the fan-out, not that Google accepted the message. Delivery itself is
 * verified against FCM once the credentials exist.
 */
import { withTemporaryAdmin } from './admin-fixture.mjs';
import { withPayoutFixture } from './payout-fixture.mjs';
import { checkRejectionDelivered } from './notification-delivery-checks.mjs';
import {
  adminToken,
  call,
  check,
  finish,
  setAdminToken,
  setTeacherToken,
  teacherToken,
} from './notification-smoke-client.mjs';
import { checkTeacherSide } from './notification-teacher-checks.mjs';

await withPayoutFixture(async (fx) => {
  // Sign the teacher in — the fixture created an approved instructor.
  const otp = await call('POST', '/auth/otp/send', { mobile: fx.instructorMobile }, 200, '');
  const login = await call(
    'POST',
    '/auth/otp/verify',
    { mobile: fx.instructorMobile, code: otp?.data?.devCode },
    200,
    '',
  );
  setTeacherToken(login?.data?.accessToken ?? '');
  check('teacher signed in', teacherToken.length > 20, true);

  await withTemporaryAdmin(async ({ email, password }) => {
    const adminLogin = await call(
      'POST',
      '/admin/auth/login',
      { email, password },
      200,
      '',
    );
    setAdminToken(adminLogin?.data?.accessToken ?? '');
    check('admin signed in', adminToken.length > 20, true);

    // -------------------------------------------------- 1. the event catalogue
    console.log('\n--- the spec chapter 9 matrix is served to the admin panel ---');
    const events = await call('GET', '/admin/notifications/events');
    check('every event is listed', events?.meta?.count >= 30, true);

    const confirmed = events?.data?.find((e) => e.eventKey === 'booking.confirmed');
    check('booking.confirmed routes push+SMS+email+in-app to the customer', confirmed?.channels?.customer, [
      'PUSH',
      'SMS',
      'EMAIL',
      'IN_APP',
    ]);
    check('and in-app to the admin', confirmed?.channels?.admin, ['IN_APP']);
    check('it declares its placeholders', confirmed?.variables?.includes('bookingCode'), true);

    const offer = events?.data?.find((e) => e.eventKey === 'offer.created');
    check('the offer is high priority', offer?.priority, 'high');
    check('and goes to nobody but the teacher', offer?.channels?.customer, []);

    const campaign = events?.data?.find((e) => e.eventKey === 'campaign.broadcast');
    check('only the campaign is promotional', campaign?.promotional, true);
    check('a transactional event is not', confirmed?.promotional, false);

    // ------------------------------------------------------ 2. template rules
    console.log('\n--- template copy is validated against the event ---');
    const badVar = await call(
      'PUT',
      '/admin/notifications/templates',
      {
        eventKey: 'booking.confirmed',
        channel: 'SMS',
        audience: 'CUSTOMER',
        body: 'Hi {{nonsense}}, booking {{bookingCode}} confirmed.',
      },
      400,
    );
    check('copy using an undeclared variable is refused', badVar?.error?.code, 'VALIDATION_FAILED');
    check('and the response lists what is available', Array.isArray(badVar?.error?.details?.available), true);

    await call(
      'PUT',
      '/admin/notifications/templates',
      { eventKey: 'not.a.real.event', channel: 'SMS', audience: 'CUSTOMER', body: 'x' },
      400,
    );

    const saved = await call('PUT', '/admin/notifications/templates', {
      eventKey: 'document.rejected',
      channel: 'PUSH',
      audience: 'INSTRUCTOR',
      title: 'Action needed',
      body: 'Your {{docType}} was declined: {{remarks}}',
    });
    check('a valid template saves', saved?.data?.eventKey, 'document.rejected');
    const templateId = saved?.data?.id;

    // Upsert, not duplicate.
    const again = await call('PUT', '/admin/notifications/templates', {
      eventKey: 'document.rejected',
      channel: 'PUSH',
      audience: 'INSTRUCTOR',
      title: 'Action needed',
      body: 'Your {{docType}} needs a new upload: {{remarks}}',
    });
    check('re-saving upserts rather than duplicating', again?.data?.id, templateId);

    const bankDoc = await checkRejectionDelivered(fx);
    await checkTeacherSide();

    // ----------------------------------------------------- 9. template removal
    console.log('\n--- deleting a template falls back to the built-in copy ---');
    await call('DELETE', `/admin/notifications/templates/${templateId}`, null, 200);
    const gone = await call('GET', '/admin/notifications/templates?eventKey=document.rejected');
    check('the template is gone', gone?.meta?.count, 0);

    await call(
      'POST',
      `/admin/instructors/${fx.instructorId}/documents/${bankDoc.id}/verify`,
      { verifyStatus: 'REJECTED', remarks: 'Second look, still illegible' },
    );
    const afterDelete = await call(
      'GET',
      '/admin/notifications/outbox?eventKey=document.rejected&channel=PUSH&limit=5',
    );
    const newest = afterDelete?.data?.[0];
    check(
      'the next notification used the built-in copy, not silence',
      newest?.title,
      'Document needs attention',
    );
    check('and still filled its placeholders', newest?.body?.includes('Second look'), true);
  });
});

finish();
