/** Removes the world `trainer-app-fixture.mjs` made. */

/** Children first — every FK here is `Restrict` or `Cascade`, never a dangle. */
export async function removeWorld(db, made) {
  await db.earning.deleteMany({ where: { instructorId: made.trainerId } });
  await db.assignment.deleteMany({ where: { instructorId: made.trainerId } });
  await db.bookingStatusHistory.deleteMany({ where: { bookingId: made.bookingId } });
  // Raised by the page-32 Cancel button; Restrict on the booking, so it has
  // to go before the booking does.
  await db.refund.deleteMany({ where: { bookingId: made.bookingId } });
  await db.bookingSession.deleteMany({ where: { bookingId: made.bookingId } });
  await db.booking.deleteMany({ where: { id: made.bookingId } });
  await db.address.deleteMany({ where: { id: made.addressId } });
  await db.customerProfile.deleteMany({ where: { id: made.customerId } });
  await db.instructorServiceArea.deleteMany({ where: { instructorId: made.trainerId } });
  await db.instructorService.deleteMany({ where: { instructorId: made.trainerId } });
  await db.instructorProfile.deleteMany({ where: { id: made.trainerId } });
  await db.user.deleteMany({
    where: { id: { in: [made.trainerUserId, made.customerUserId] } },
  });
  await db.service.deleteMany({ where: { id: made.serviceId } });
  await db.serviceCategory.deleteMany({ where: { id: made.categoryId } });
  await db.serviceArea.deleteMany({ where: { id: made.areaId } });
  await db.city.deleteMany({ where: { id: made.cityId } });
}
