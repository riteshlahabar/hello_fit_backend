/** Pages 31, 33 and 34, the §4.7 request and its answer, for `smoke-trainer-tabs.mjs`. */

export async function checkRequests(s, as, made) {
  s.section('page 31 — the §4.7 request inbox');
  const requests = await as('GET', '/app/instructor/requests');
  s.check('one request', requests?.meta?.count, 1);
  s.check('it is the customer’s own pick', requests?.data?.[0]?.mode, 'DIRECT');
  s.check('received at is a timestamp', /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(requests?.data?.[0]?.receivedAt), true);
  s.check('a direct request does not expire', requests?.data?.[0]?.expiresAt, null);
  s.check('slot range reads as a range', requests?.data?.[0]?.slot?.range, '07:30 AM – 08:30 AM');
  s.check('amount on the request', requests?.data?.[0]?.amount, 800);
  s.check('the goal page 31 quotes', requests?.data?.[0]?.goal, 'Build strength and improve overall fitness');
  s.check('health notes the trainer must read before arriving',
    requests?.data?.[0]?.healthNotes,
    'Recovering from a knee injury — no deep squats');
  s.check('but still no contact details', requests?.data?.[0]?.client?.mobile, undefined);

  s.section('page 34 — reject needs a reason, and never substitutes a trainer');
  await as('POST', `/app/instructor/requests/${made.requestId}/reject`, {}, 400);
  const rejected = await as('POST', `/app/instructor/requests/${made.requestId}/reject`, {
    reason: 'Not available at the requested time',
    message: 'Already booked that morning.',
  }, 201);
  s.check('rejected', rejected?.data?.response, 'REJECTED');
  s.check('and did NOT cascade to someone else', rejected?.data?.cascaded, false);
  s.check('a second answer is refused',
    s.errorCode(await as('POST', `/app/instructor/requests/${made.requestId}/reject`, { reason: 'again' }, 409)),
    'DUPLICATE_RESOURCE');

  const afterReject = await as('GET', '/app/instructor/requests');
  s.check('inbox is empty', afterReject?.meta?.count, 0);
  const parked = await s.cleanup((db) =>
    db.bookingSession.findUnique({ where: { id: made.sessionIds[4] } }),
  );
  s.check('session parked for admin', parked?.status, 'REASSIGNMENT_NEEDED');
  s.check('and the trainer is detached', parked?.instructorId, null);

  s.section('page 33 — accept, on a fresh direct request');
  const second = await s.cleanup((db) =>
    db.assignment.create({
      data: {
        sessionId: made.sessionIds[3],
        instructorId: made.trainerId,
        mode: 'DIRECT',
        response: 'PENDING',
      },
    }),
  );
  const accepted = await as('POST', `/app/instructor/requests/${second.id}/accept`, {
    note: 'See you at 7:30.',
  }, 201);
  s.check('accepted', accepted?.data?.response, 'ACCEPTED');
  const assigned = await s.cleanup((db) =>
    db.bookingSession.findUnique({ where: { id: made.sessionIds[3] } }),
  );
  s.check('session is ASSIGNED', assigned?.status, 'ASSIGNED');
  s.check('and the note landed', assigned?.notesByInstructor, 'See you at 7:30.');
}
