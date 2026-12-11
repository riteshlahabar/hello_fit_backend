/**
 * The 12 questions of the client's "Mandatory Questioner" docx (10-12-2026),
 * verbatim except three typos ("is past", "Harmonal imabalance", "Lumber").
 * Called from `seed.ts`.
 *
 * Idempotent the strict way: it writes only into an empty `questions` table
 * (soft-deleted rows count), so a re-run never duplicates a question and
 * never undoes an admin's edit, reorder or delete.
 */
import type { PrismaClient } from '../generated/prisma/client';
import type {
  QuestionAnswerType,
  QuestionStage,
} from '../generated/prisma/enums';

interface SeedQuestion {
  question: string;
  stage: QuestionStage;
  answerType: QuestionAnswerType;
  options?: string[];
  allowedExperienceOptions?: string[];
}

const B: QuestionStage = 'BEFORE_TRAINER';
const A: QuestionStage = 'AFTER_BOOKING';
/** Premium + Elite — the two options carrying the Special Population certificate. */
const SPECIAL = ['PT_SP_1Y_PLUS', 'PT_SP_3Y_PLUS'];

const QUESTIONS: SeedQuestion[] = [
  { stage: B, answerType: 'YES_NO', allowedExperienceOptions: SPECIAL, question: 'Do you have any ongoing medical condition?' },
  { stage: B, answerType: 'YES_NO', allowedExperienceOptions: SPECIAL, question: 'Do you have any previous medical history?' },
  {
    stage: B,
    answerType: 'YES_NO_DETAILS',
    allowedExperienceOptions: SPECIAL,
    question:
      'Do you know of any other reason why you should take special care while performing physical activity? If yes please describe.',
  },
  // The docx gives no rule for this one — off until the client says (q?).
  { stage: B, answerType: 'YES_NO', question: 'Are you pregnant?' },
  { stage: A, answerType: 'YES_NO_DETAILS', question: 'Have you gone through any surgery in past 12 months? If yes please describe.' },
  { stage: A, answerType: 'YES_NO', question: 'Are you currently on medication for blood pressure or heart condition?' },
  {
    stage: A,
    answerType: 'MULTI_CHOICE',
    question: 'Have you had or have any of the following health condition?',
    options: [
      'Heart Attack', 'Stroke', 'Chest Pain', 'Heart Disease', 'Slip Disc Lumbar',
      'Slip Disc Cervical', 'Fainting Spell', 'None of the above',
    ],
  },
  {
    stage: A,
    answerType: 'MULTI_CHOICE',
    question: 'Do you currently have or had health condition mentioned below?',
    options: [
      'Thyroid', 'Hormonal imbalance', 'Gout', 'Allergies', 'Alcoholism/substance abuse',
      'Numbness or tingling', 'Seizures', 'Diabetes', 'Dizziness', 'Anemia', 'Asthma',
      'Lung problem', 'Shortness of breath', 'Irregular heart beat', 'High blood pressure',
      'Anxiety', 'Spondylitis', 'High cholesterol', 'Use of steroids or peptides',
      'Use of laxatives or diuretics', 'Depression', 'Skin infection',
      'Muscle or joint or back disorder or pain that could be aggravated by physical activity',
      'None of the above',
    ],
  },
  { stage: A, answerType: 'TEXT', question: 'If you are presently taking any medication please give details.' },
  { stage: A, answerType: 'TEXT', question: 'Please give details of your physician name and contact details.' },
  { stage: A, answerType: 'YES_NO', question: 'Does your physician know that you are participating in an exercise program?' },
  { stage: A, answerType: 'TEXT', question: 'Emergency contact person name and contact details.' },
];

export async function seedQuestionnaire(prisma: PrismaClient): Promise<void> {
  const existing = await prisma.question.count();
  if (existing > 0) {
    console.log(`  questionnaire: ${existing} rows already, left as they are`);
    return;
  }

  const order: Record<QuestionStage, number> = { BEFORE_TRAINER: 0, AFTER_BOOKING: 0 };
  await prisma.question.createMany({
    data: QUESTIONS.map((q) => ({
      question: q.question,
      stage: q.stage,
      answerType: q.answerType,
      options: q.options ?? [],
      allowedExperienceOptions: q.allowedExperienceOptions ?? [],
      sortOrder: (order[q.stage] += 1),
    })),
  });
  console.log(`  questionnaire: ${QUESTIONS.length} questions`);
}
