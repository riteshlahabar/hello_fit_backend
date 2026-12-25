/** Blacklisting a customer and suspending the login, for `smoke-admin-customers.mjs`. */

export async function checkAccess({ call, check }, { customerId, mobile }) {
  // =======================================================================
  console.log('\n--- block: the blacklist, reason mandatory ---');
  // =======================================================================
  await call(
    'POST',
    `/admin/customers/${customerId}/block`,
    { isBlocked: true },
    400,
  );

  const blocked = await call('POST', `/admin/customers/${customerId}/block`, {
    isBlocked: true,
    reason: 'Repeated no-shows at the door.',
  });
  check('isBlocked set', blocked?.data?.isBlocked, true);
  check(
    'reason recorded',
    blocked?.data?.blockReason,
    'Repeated no-shows at the door.',
  );
  check('no sessions to worry about', blocked?.data?.upcomingSessions, 0);

  const blockedList = await call(
    'GET',
    `/admin/customers?q=${mobile}&isBlocked=true`,
  );
  check('the filter returns exactly that row', blockedList?.data?.length, 1);

  const unblocked = await call('POST', `/admin/customers/${customerId}/block`, {
    isBlocked: false,
  });
  check('block cleared', unblocked?.data?.isBlocked, false);
  check('reason cleared with it', unblocked?.data?.blockReason, null);

  // =======================================================================
  console.log('\n--- status: suspend ends the app session ---');
  // =======================================================================
  await call(
    'POST',
    `/admin/customers/${customerId}/status`,
    { status: 'DELETED', reason: 'Asked to be removed' },
    400,
  );

  const suspended = await call(
    'POST',
    `/admin/customers/${customerId}/status`,
    { status: 'SUSPENDED', reason: 'Payment dispute under investigation.' },
  );
  check('account suspended', suspended?.data?.user?.status, 'SUSPENDED');
  check('suspendedAt stamped', typeof suspended?.data?.user?.suspendedAt, 'string');
  check('the login was revoked', suspended?.data?.revokedSessions >= 1, true);

  const suspendedList = await call(
    'GET',
    `/admin/customers?q=${mobile}&status=SUSPENDED`,
  );
  check('the status filter returns that row', suspendedList?.data?.length, 1);

  const reinstated = await call(
    'POST',
    `/admin/customers/${customerId}/status`,
    { status: 'ACTIVE', reason: 'Dispute resolved in their favour.' },
  );
  check('account active again', reinstated?.data?.user?.status, 'ACTIVE');
  check('suspendedAt cleared', reinstated?.data?.user?.suspendedAt, null);
  check('suspendReason cleared', reinstated?.data?.user?.suspendReason, null);
}
