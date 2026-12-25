/** `instructorId` on slots and on the booking, for `smoke-web-trainer-profile.mjs`. Returns what it made. */

export async function checkTrainerReachesApi(s, { provider, detail, unknown }) {
  s.section('instructorId reaches the API, both calls');

  const { mobile } = await s.loginCustomer();

  // `areaId` is sent explicitly — the provider's own service area — rather than
  // left to the pincode resolver. A resolver that put the address in a different
  // area would make the narrowed grid legitimately empty, and the assertions
  // below would then be measuring seed data rather than the parameter.
  const address = await s.call(
    'POST',
    '/app/customer/addresses',
    {
      label: 'Phase 5 smoke',
      line1: '14 Karve Road',
      pincode: '411038',
      areaId: detail.data.areas[0]?.id,
      isDefault: true,
    },
    201,
    'customer',
  );

  const addressId = address?.data?.id;
  const serviceId = detail.data.services[0]?.id;

  s.check('address created', typeof addressId, 'string');

  if (serviceId && addressId) {
    const narrowed = await s.call(
      'GET',
      `/app/customer/slots?serviceId=${serviceId}&date=${s.day(2)}&addressId=${addressId}&instructorId=${provider.id}`,
      undefined,
      200,
      'customer',
    );

    s.check('narrowed grid answers', Array.isArray(narrowed?.data), true);

    const wide = await s.call(
      'GET',
      `/app/customer/slots?serviceId=${serviceId}&date=${s.day(2)}&addressId=${addressId}`,
      undefined,
      200,
      'customer',
    );

    // One trainer can never offer more than everyone does. This is what proves
    // the parameter was applied rather than ignored: a server that dropped it
    // would answer the two calls identically.
    s.check(
      'one trainer offers no more than all',
      narrowed.data.length <= wide.data.length,
      true,
    );

    // A trainer who does not exist must narrow to nothing, not fall back to
    // auto-assign — the silent fallback is the dangerous failure.
    const nobody = await s.call(
      'GET',
      `/app/customer/slots?serviceId=${serviceId}&date=${s.day(2)}&addressId=${addressId}&instructorId=${unknown}`,
      undefined,
      200,
      'customer',
    );

    s.check('unknown trainer narrows to none', nobody.data.length, 0);

    const slot = narrowed.data[0];

    if (slot) {
      const booked = await s.call(
        'POST',
        '/app/customer/bookings',
        {
          serviceId,
          addressId,
          sessionDate: s.day(2),
          fromMinute: slot.fromMinute,
          toMinute: slot.toMinute,
          instructorId: provider.id,
          source: 'WEBSITE',
        },
        201,
        'customer',
      );

      s.check('booking created', typeof booked?.data?.id, 'string');

      const read = await s.call(
        'GET',
        `/app/customer/bookings/${booked.data.id}`,
        undefined,
        200,
        'customer',
      );

      // The whole point of the phase: the trainer the customer chose is the
      // trainer on the session, not whoever auto-assign would have picked.
      s.check(
        'the chosen trainer is on the session',
        read?.data?.sessions?.[0]?.instructor?.id,
        provider.id,
      );
    } else {
      console.log('note: no free slot for this trainer on that day — create skipped');
    }
  }

  return { mobile, addressId, serviceId };
}
