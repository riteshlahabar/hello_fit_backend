/**
 * Fixtures for `smoke-questionnaire-prefill.mjs`, kept apart under the
 * 200-line rule: the temporary questions whose edits must drop a saved
 * answer, and the suite's own teardown.
 */
import { removePair } from './questionnaire-fixture.mjs';

const after = (question, answerType, options = []) => ({
  question, answerType, options, stage: 'AFTER_BOOKING', isActive: true,
});

/** One question per way an answer goes stale, and `kept`, which must survive its edit. */
export async function addQuestions(s, stamp, ids) {
  const add = async (name, answerType, options) => {
    const body = after(`Smoke ${name} ${stamp}`, answerType, options);
    const row = (await s.call('POST', '/admin/questions', body, 201))?.data;
    ids.push(row?.id);
    return { ...body, id: row?.id };
  };
  return {
    kept: await add('kept', 'MULTI_CHOICE', ['A', 'B, with comma']),
    lostOption: await add('lost option', 'MULTI_CHOICE', ['A', 'B', 'C']),
    toText: await add('to text', 'YES_NO'),
    toYesNo: await add('to yes/no', 'YES_NO_DETAILS'),
    off: await add('off', 'TEXT'),
    gone: await add('gone', 'TEXT'),
  };
}

/** What the first booking answers to them. */
export const answersTo = (t) => ({
  [t.kept.id]: { answer: ['B, with comma'] },
  [t.lostOption.id]: { answer: ['A', 'B'] },
  [t.toText.id]: { answer: 'Yes' },
  [t.toYesNo.id]: { answer: 'Yes', details: 'Left knee' },
  [t.off.id]: { answer: 'Before it was switched off' },
  [t.gone.id]: { answer: 'Before it was deleted' },
});

/** The administrator changes every one of them, and adds a new question. */
export async function editQuestions(s, stamp, t, ids) {
  const put = (row, change) => {
    const { id, ...body } = row;
    return s.call('PUT', `/admin/questions/${id}`, { ...body, ...change });
  };
  await put(t.kept, { question: `Smoke kept ${stamp}, reworded` });
  await put(t.lostOption, { options: ['A', 'C'] });
  await put(t.toText, { answerType: 'TEXT' });
  await put(t.toYesNo, { answerType: 'YES_NO' });
  await put(t.off, { isActive: false });
  await s.call('DELETE', `/admin/questions/${t.gone.id}`);
  const fresh = await s.call('POST', '/admin/questions', after(`Smoke new ${stamp}`, 'TEXT'), 201);
  ids.push(fresh?.data?.id);
  return fresh?.data?.id;
}

/** Everything the suite made: bookings and answers, questions, trainers, customers. */
export async function removeAll(db, { made, addressIds, bookingIds, questionIds, mobiles }) {
  if (made) await removePair(db, made, addressIds, bookingIds, questionIds);
  await db.auditLog.deleteMany({ where: { entityId: { in: questionIds } } });
  await db.otpRequest.deleteMany({ where: { mobile: { in: mobiles } } });
  await db.user.deleteMany({ where: { mobile: { in: mobiles } } });
}
