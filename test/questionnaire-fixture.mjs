/**
 * Fixtures for `smoke-questionnaire.mjs`, kept apart under the 200-line rule.
 *
 * Two public providers on ONE service: A holds a Special Population option
 * (in the `questionnaire` setting's list), B holds a Personal-Trainer-only
 * option (not in it). That pair is what proves `restricted=true` filters by
 * the setting. Built on `provider-search-fixture` + `booking-flow-fixture`.
 */
import { createProvider, removeProvider } from './provider-search-fixture.mjs';
import { extend, removeExtras } from './booking-flow-fixture.mjs';

/** In the default `restrictedExperienceOptions` — `questionnaire.defaults.ts`. */
export const TIER_4 = 'PT_SP_3Y_PLUS';
/** Not in it. */
export const TIER_1 = 'PT_UPTO_2Y';

export async function createPair(db, stamp) {
  const a = await createProvider(db, stamp);
  const stampB = String(Number(stamp) + 1).padStart(6, '0').slice(-6);
  const b = await createProvider(db, stampB);
  const extra = await extend(db, a, stamp);

  await db.instructorProfile.update({ where: { id: a.providerId }, data: { experienceOption: TIER_4 } });
  await db.instructorProfile.update({ where: { id: b.providerId }, data: { experienceOption: TIER_1 } });

  // B teaches A's service too, so one `serviceId` search can hold both.
  await db.instructorService.create({
    data: { instructorId: b.providerId, serviceId: a.serviceId, isActive: true },
  });
  await db.instructorService.updateMany({
    where: { instructorId: { in: [a.providerId, b.providerId] } },
    data: { approvedAt: new Date() },
  });

  return { a, b, extra };
}

/** Answers that pass for any question list: No, No, a line of text, the first option. */
export function answersFor(questions, overrides = {}) {
  return questions.map((q) => {
    if (overrides[q.id] !== undefined) return { questionId: q.id, ...overrides[q.id] };
    if (q.answerType === 'TEXT') return { questionId: q.id, answer: 'Smoke answer' };
    if (q.answerType === 'MULTI_CHOICE') return { questionId: q.id, answer: [q.options[0]] };
    return { questionId: q.id, answer: 'No' };
  });
}

/** B before A: B's offering points at A's service. Answers go with their booking (cascade). */
export async function removePair(db, made, addressIds, bookingIds, tempQuestionIds) {
  await removeExtras(db, made.a, made.extra, addressIds, bookingIds);
  await removeProvider(db, made.b);
  await removeProvider(db, made.a);
  await db.question.deleteMany({ where: { id: { in: tempQuestionIds } } });
}
