/** The admin half, from review to approval and suspension, for `smoke-instructor.mjs`. */
import { call, check, setAdminToken, upload } from './instructor-smoke-client.mjs';

export async function checkAdminReview({ email, password }) {
  console.log('\n--- admin: review the application ---');
  const login = await call('POST', '/admin/auth/login', { email, password });
  const adminToken = login?.data?.accessToken ?? '';
  setAdminToken(adminToken);
  check('admin signed in', adminToken.length > 20, true);

  const queue = await call(
    'GET',
    '/admin/instructors?stage=DOCUMENTS_SUBMITTED&limit=5',
    null,
    200,
    true,
  );
  check('the applicant is in the pipeline', queue?.data?.length > 0, true);

  const instructorId = queue?.data?.find((r) => r.name === 'Smoke Teacher')?.id;
  check('found our applicant', typeof instructorId === 'string', true);

  const detail = await call('GET', `/admin/instructors/${instructorId}`, null, 200, true);
  check('approval is blocked on verification', detail?.data?.approval?.ok, false);
  check(
    'APPROVED is offered from here (the two middle stages are gone)',
    detail?.data?.allowedStages?.includes('APPROVED'),
    true,
  );
  check(
    'and the dropped stages are not offered',
    detail?.data?.allowedStages?.some((s) =>
      ['SCREENING_CALL', 'DEMO_SESSION'].includes(s),
    ),
    false,
  );

  // A legal transition, refused on the documents. That gate is now the only
  // thing standing between APPLIED and APPROVED, so it carries the weight.
  console.log('\n--- approval cannot be clicked past the document checks ---');
  await call('POST', `/admin/instructors/${instructorId}/stage`, { stage: 'APPROVED', reason: 'rush' }, 400, true);
  await call('POST', `/admin/instructors/${instructorId}/stage`, { stage: 'APPLIED', reason: 'reopen' }, 200, true);
  await call('POST', `/admin/instructors/${instructorId}/stage`, { stage: 'DEMO_SESSION', reason: 'off the pipeline' }, 400, true);
  await call('POST', `/admin/instructors/${instructorId}/stage`, { stage: 'DOCUMENTS_SUBMITTED', reason: 'back on track' }, 200, true);

  console.log('\n--- verify the documents ---');
  const adminDocs = detail?.data?.documents ?? [];
  const rejectMe = adminDocs.find((d) => d.docType === 'PAN');
  await call(
    'POST',
    `/admin/instructors/${instructorId}/documents/${rejectMe.id}/verify`,
    { verifyStatus: 'REJECTED' },
    400,
    true,
  );
  const rejected = await call(
    'POST',
    `/admin/instructors/${instructorId}/documents/${rejectMe.id}/verify`,
    { verifyStatus: 'REJECTED', remarks: 'Blurred scan, please re-upload' },
    200,
    true,
  );
  check('document rejected', rejected?.data?.verifyStatus, 'REJECTED');

  const afterReject = await call('GET', `/admin/instructors/${instructorId}`, null, 200, true);
  check('kyc drops to REJECTED, not PENDING', afterReject?.data?.kycStatus, 'REJECTED');

  // The teacher replaces it and verification resumes.
  await upload('PAN');
  for (const d of (await call('GET', `/admin/instructors/${instructorId}`, null, 200, true))?.data
    ?.documents ?? []) {
    if (d.verifyStatus !== 'VERIFIED') {
      await call(
        'POST',
        `/admin/instructors/${instructorId}/documents/${d.id}/verify`,
        { verifyStatus: 'VERIFIED' },
        200,
        true,
      );
    }
  }

  const verified = await call('GET', `/admin/instructors/${instructorId}`, null, 200, true);
  check('kyc now VERIFIED', verified?.data?.kycStatus, 'VERIFIED');
  check('approval is open', verified?.data?.approval?.ok, true);

  console.log('\n--- approve in one decision ---');
  const moved = await call(
    'POST',
    `/admin/instructors/${instructorId}/stage`,
    { stage: 'APPROVED', reason: 'smoke test' },
    200,
    true,
  );
  check('moved to APPROVED', moved?.data?.onboarding?.stage, 'APPROVED');

  const approved = await call('GET', `/admin/instructors/${instructorId}`, null, 200, true);
  check('joinedAt stamped on approval', typeof approved?.data?.joinedAt === 'string', true);
  check('an approved teacher cannot be rejected outright', approved?.data?.allowedStages, [
    'DOCUMENTS_SUBMITTED',
  ]);

  console.log('\n--- a verified document is locked to the teacher ---');
  await upload('PAN', {}, 409);
  const lockedDoc = approved?.data?.documents?.find((d) => d.verifyStatus === 'VERIFIED');
  await call('DELETE', `/app/instructor/documents/${lockedDoc.id}`, null, 409);

  console.log('\n--- ops fields and suspension ---');
  await call(
    'PATCH',
    `/admin/instructors/${instructorId}`,
    { dailySessionCap: 5 },
    200,
    true,
  );
  const suspended = await call(
    'POST',
    `/admin/instructors/${instructorId}/status`,
    { status: 'SUSPENDED', reason: 'smoke test suspension' },
    200,
    true,
  );
  check('status changed', suspended?.data?.status, 'SUSPENDED');
  check('and forced off duty, so the slot grid stops offering them', suspended?.data?.dutyStatus, 'OFF_DUTY');
  check('upcoming sessions reported for reassignment', typeof suspended?.data?.upcomingSessions, 'number');
}
