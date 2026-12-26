/** Every policy group under its `app_settings` key; the values are in `settings.defaults.ts`. */
import type {
  AssignmentPolicy,
  PaymentPolicy,
  RefundRetryPolicy,
  RefundSlabs,
  ReschedulePolicy,
  SchedulingPolicy,
} from './booking-policy.types';
import type {
  CustomerPolicy,
  ReviewPolicy,
  SessionCodePolicy,
  SupportPolicy,
} from './customer-policy.types';
import type { ExperiencePolicy } from './experience.defaults';
import type {
  OnboardingPolicy,
  PayoutPolicy,
  TrainerAppPolicy,
} from './trainer-policy.types';

export interface HelloFitSettings {
  refundSlabs: RefundSlabs;
  reschedulePolicy: ReschedulePolicy;
  assignment: AssignmentPolicy;
  scheduling: SchedulingPolicy;
  payment: PaymentPolicy;
  refundRetry: RefundRetryPolicy;
  payout: PayoutPolicy;
  review: ReviewPolicy;
  sessionCode: SessionCodePolicy;
  customer: CustomerPolicy;
  onboarding: OnboardingPolicy;
  /** The four page-16 experience options — `experience.defaults.ts`. */
  experience: ExperiencePolicy;
  trainerApp: TrainerAppPolicy;
  support: SupportPolicy;
}
