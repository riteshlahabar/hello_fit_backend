import type { OnboardingPolicy } from '../settings/settings.defaults';
import type { OnboardingStage } from '../../generated/prisma/enums';

/** The stage machine: the path, the legal moves and how far along it is. */

/** The happy path, in order. `REJECTED` is reachable from anywhere. */
export const STAGE_SEQUENCE: OnboardingStage[] = [
  'APPLIED',
  'DOCUMENTS_SUBMITTED',
  'SCREENING_CALL',
  'DEMO_SESSION',
  'APPROVED',
];

/**
 * Stages reachable from `current`, honouring the policy's optional steps.
 *
 * Rules, in one place so the controller cannot invent a shortcut:
 * - forward one step at a time, skipping any step the policy disables;
 * - **`APPROVED` or `REJECTED` from any non-terminal stage** (client,
 *   20-11-2026): admin decides straight from the trainer table, so the dialog
 *   offers those two and nothing else. Approval is *not* loosened by this —
 *   `canApprove` still gates it on every must-verify document, and the stage
 *   endpoint checks that separately. This only says the move is legal;
 * - back one step, so ops can undo a misclick;
 * - `REJECTED` → `APPLIED` to reopen an application, or straight to `APPROVED`.
 */
export function allowedTransitions(
  policy: OnboardingPolicy,
  current: OnboardingStage,
): OnboardingStage[] {
  if (current === 'REJECTED') return ['APPLIED', 'APPROVED'];

  const path = STAGE_SEQUENCE.filter(
    (stage) =>
      (stage !== 'SCREENING_CALL' || policy.screeningCallRequired) &&
      (stage !== 'DEMO_SESSION' || policy.demoSessionRequired),
  );

  const index = path.indexOf(current);
  // A stage the policy has since disabled: let ops move forward out of it
  // rather than stranding the applicant.
  if (index === -1) return [...path.slice(1), 'REJECTED'];

  const next: OnboardingStage[] = [];
  if (index > 0) next.push(path[index - 1]);
  if (index < path.length - 1) next.push(path[index + 1]);
  if (current !== 'APPROVED') {
    if (!next.includes('APPROVED')) next.push('APPROVED');
    next.push('REJECTED');
  }

  return next;
}

export function canTransition(
  policy: OnboardingPolicy,
  from: OnboardingStage,
  to: OnboardingStage,
): boolean {
  return allowedTransitions(policy, from).includes(to);
}

/**
 * Where the applicant is, as a percentage, for the app's "Application status"
 * card. Based on the stages this policy actually uses, so disabling the demo
 * step does not leave everyone stuck at 75%.
 */
export function stageProgressPercent(
  policy: OnboardingPolicy,
  stage: OnboardingStage,
): number {
  if (stage === 'REJECTED') return 0;
  if (stage === 'APPROVED') return 100;

  const path = STAGE_SEQUENCE.filter(
    (s) =>
      (s !== 'SCREENING_CALL' || policy.screeningCallRequired) &&
      (s !== 'DEMO_SESSION' || policy.demoSessionRequired),
  );
  const index = path.indexOf(stage);
  if (index === -1) return 0;
  return Math.round((index / (path.length - 1)) * 100);
}
