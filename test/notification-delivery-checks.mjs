/** Sections 3 to 5 of `smoke-notification.mjs`: a rejected document, from the fan-out to the send. */
import { BASE, adminToken, call, check } from './notification-smoke-client.mjs';

/** Rejects the fixture teacher's bank document and hands it back. */
export async function checkRejectionDelivered(fx) {
  // ------------------------------- 3. a real domain action fans out properly
  console.log('\n--- rejecting a KYC document notifies the teacher ---');
  const detail = await call('GET', `/admin/instructors/${fx.instructorId}`);
  const bankDoc = detail?.data?.documents?.find((d) => d.docType === 'BANK_DETAILS');
  check('the fixture teacher has a verified bank document', bankDoc?.verifyStatus, 'VERIFIED');

  // Upload something rejectable: use the existing doc via a re-verify to
  // REJECTED, which is exactly what an ops reviewer does.
  const rejected = await call(
    'POST',
    `/admin/instructors/${fx.instructorId}/documents/${bankDoc.id}/verify`,
    { verifyStatus: 'REJECTED', remarks: 'Statement is illegible' },
  );
  check('document rejected', rejected?.data?.verifyStatus, 'REJECTED');

  const outbox = await call(
    'GET',
    '/admin/notifications/outbox?eventKey=document.rejected&limit=20',
  );
  check('the rejection queued outbox rows', outbox?.meta?.total > 0, true);

  const teacherRows = outbox?.data?.filter((r) => r.audience === 'INSTRUCTOR');
  const channels = [...new Set(teacherRows?.map((r) => r.channel))].sort((a, b) => a.localeCompare(b));
  check('on push, SMS and email, per the matrix', channels, ['EMAIL', 'PUSH', 'SMS']);

  const pushRow = teacherRows?.find((r) => r.channel === 'PUSH');
  check('copy came from the admin template, not the built-in default', pushRow?.title, 'Action needed');
  check('and the placeholders were filled', pushRow?.body, 'Your BANK_DETAILS needs a new upload: Statement is illegible');
  check('with no placeholder left behind', pushRow?.body?.includes('{{'), false);
  check('the SMS row carries a destination', Boolean(teacherRows?.find((r) => r.channel === 'SMS')?.destination), true);
  check('rendered at enqueue time, so a templateId is recorded', Boolean(pushRow?.templateId), true);

  // -------------------------------------------------- 4. the in-app channel
  console.log('\n--- the admin in-app row appeared (document.rejected -> ADMIN: IN_APP) ---');
  const adminInApp = await call(
    'GET',
    '/admin/notifications/outbox?eventKey=document.rejected&channel=IN_APP',
  );
  check('IN_APP is never queued in the outbox', adminInApp?.meta?.total, 0);

  const inbox = await call('GET', '/admin/notifications/inbox?limit=5');
  const inboxRow = inbox?.data?.find((n) => n.eventKey === 'document.rejected');
  check('the admin inbox carries the in-app row', Boolean(inboxRow), true);
  check('addressed to the admin, not a user', inboxRow?.userId, null);
  check('and starts unread', inboxRow?.readAt, null);
  check('the unread tally counts it', inbox?.meta?.unread > 0, true);

  const readIt = await call(
    'POST',
    `/admin/notifications/inbox/${inboxRow?.id}/read`,
    null,
  );
  check('the admin can mark it read', readIt?.data?.updated, 1);

  // ------------------------------------- 5. dispatch delivers what is queued
  console.log('\n--- waiting for the dispatch cron (runs every minute) ---');
  let delivered = 0;
  for (let i = 0; i < 75; i += 1) {
    const row = await fetch(
      `${BASE}/admin/notifications/outbox?eventKey=document.rejected&status=SENT`,
      { headers: { authorization: `Bearer ${adminToken}` } },
    ).then((r) => r.json());
    delivered = row?.meta?.total ?? 0;
    if (delivered > 0) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  check('the dispatch cron sent the queued rows', delivered > 0, true);

  const sent = await call(
    'GET',
    '/admin/notifications/outbox?eventKey=document.rejected&status=SENT',
  );
  const sentRow = sent?.data?.[0];
  check('with a sentAt timestamp', Boolean(sentRow?.sentAt), true);
  check('a provider message id', Boolean(sentRow?.providerMessageId), true);
  check('one attempt, no error', [sentRow?.attempts, sentRow?.lastError], [1, null]);

  console.log('\n--- push with no registered device is suppressed, not failed ---');
  const suppressed = await call(
    'GET',
    '/admin/notifications/outbox?channel=PUSH&status=SUPPRESSED',
  );
  check('suppressed rows carry a reason', suppressed?.meta?.total === 0 || Boolean(suppressed?.data?.[0]?.suppressedReason), true);

  return bankDoc;
}
