import { Injectable } from '@nestjs/common';
import { AdminAssignService } from './admin-assign.service';
import { AssignmentRepository } from './assignment.repository';
import { OfferAcceptService } from './offer-accept.service';
import { OfferCascadeService } from './offer-cascade.service';
import { OfferDeclineService } from './offer-decline.service';
import { SessionMatchingService } from './session-matching.service';

/**
 * What the rest of the app injects for assignment. No rules here: each call
 * goes to the one service that owns it, and the comments live there.
 */
@Injectable()
export class AssignmentService {
  constructor(
    private readonly offers: OfferCascadeService,
    private readonly accepts: OfferAcceptService,
    private readonly declines: OfferDeclineService,
    private readonly manual: AdminAssignService,
    private readonly matching: SessionMatchingService,
    private readonly repo: AssignmentRepository,
  ) {}

  offerNextCandidate(sessionId: string) {
    return this.offers.offerNextCandidate(sessionId);
  }

  offerDirect(sessionId: string, instructorId: string) {
    return this.offers.offerDirect(sessionId, instructorId);
  }

  cascade(sessionId: string) {
    return this.offers.cascade(sessionId);
  }

  accept(instructorId: string, offerId: string) {
    return this.accepts.accept(instructorId, offerId);
  }

  decline(instructorId: string, offerId: string, reason: string) {
    return this.declines.decline(instructorId, offerId, reason);
  }

  adminAssign(params: Parameters<AdminAssignService['adminAssign']>[0]) {
    return this.manual.adminAssign(params);
  }

  listOffersForInstructor(instructorId: string) {
    return this.repo.listOffersForInstructor(instructorId);
  }

  listAssignmentQueue() {
    return this.repo.listAssignmentQueue();
  }

  candidatesFor(sessionId: string) {
    return this.matching.candidatesFor(sessionId);
  }
}
