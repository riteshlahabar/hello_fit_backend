import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { AssignmentNotifications } from './assignment.notifications';
import type { RejectionReason } from './matching.calculator';
import { OFFERABLE } from './offerable-status';
import { SessionMatchingService } from './session-matching.service';

/** Making offers: the ranked one, the customer's own pick, and the next in line. */
@Injectable()
export class OfferCascadeService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('AssignmentService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly matching: SessionMatchingService,
    private readonly notifier: AssignmentNotifications,
  ) {}

  /**
   * Ranks eligible teachers for a session and offers it to the best match
   * (spec 3.3). Returns the offer, or null when nobody is eligible — in which
   * case the session stays in the admin assignment queue with the rejection
   * reasons recorded for support to read.
   */
  async offerNextCandidate(sessionId: string) {
    const policy = this.settings.get('assignment');

    const session = await this.matching.loadSessionForMatching(sessionId);

    if (!OFFERABLE.includes(session.status as (typeof OFFERABLE)[number])) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Session is ${session.status} and cannot be offered`,
      });
    }

    // Teachers already asked for this session are skipped, so the cascade
    // moves forward rather than looping on the same person.
    const alreadyOffered = await this.prisma.assignment.findMany({
      where: { sessionId },
      select: { instructorId: true, response: true },
    });

    const exhausted = alreadyOffered.length >= policy.maxCascadeAttempts;

    if (exhausted) {
      this.logger.warn(
        `Session ${sessionId}: ${alreadyOffered.length} offers exhausted, leaving for admin`,
      );
      await this.notifier.cascadeExhausted(sessionId, alreadyOffered.length);
      return null;
    }

    const { ranked, rejected } = await this.matching.rankFor(
      session,
      alreadyOffered.map((o) => o.instructorId),
    );

    if (ranked.length === 0) {
      this.logger.warn(
        `Session ${sessionId}: no eligible teacher. Reasons: ${summarise(rejected)}`,
      );
      return null;
    }

    const best = ranked[0];
    const expiresAt = new Date(
      Date.now() + policy.offerTimeoutMinutes * 60_000,
    );

    const offer = await this.prisma.assignment.create({
      data: {
        sessionId,
        instructorId: best.instructorId,
        mode: 'AUTO',
        expiresAt,
        response: 'PENDING',
        // Kept so a disputed assignment can be explained months later.
        scoreSnapshot: {
          score: best.score,
          components: best.components,
          weights: { ...policy.weights },
          rankedCount: ranked.length,
          rejected: rejected.slice(0, 10),
        } as Prisma.InputJsonValue,
      },
    });

    this.logger.log(
      `Session ${sessionId} offered to ${best.instructorId} (score ${best.score}), expires ${expiresAt.toISOString()}`,
    );

    await this.notifier.offered(sessionId, best.instructorId, expiresAt);

    return offer;
  }

  /**
   * Offers a session to the teacher the **customer chose** (§3.6, §4.7).
   *
   * Not a ranked offer: there is nothing to rank, the customer has already
   * picked. The session keeps its `instructorId` so the slot stays held while
   * the request waits, and stays `CONFIRMED` — `todayForInstructor` only
   * lists `ASSIGNED` and later, so an unanswered request never appears on
   * anybody's timeline.
   *
   * `expiresAt` is deliberately null. An auto offer times out so the cascade
   * can move on; a direct request has nowhere to cascade to, and silently
   * expiring the provider the customer picked would substitute someone else
   * behind both their backs. It waits for an answer, and shows in the admin
   * queue meanwhile.
   */
  async offerDirect(sessionId: string, instructorId: string) {
    const existing = await this.prisma.assignment.findFirst({
      where: { sessionId, instructorId, response: 'PENDING' },
      select: { id: true },
    });

    if (existing) return existing;

    const offer = await this.prisma.assignment.create({
      data: { sessionId, instructorId, mode: 'DIRECT', response: 'PENDING' },
    });

    this.logger.log(
      `Session ${sessionId} requested directly from ${instructorId} (customer's choice)`,
    );

    // The same card as a ranked offer, minus the countdown — a direct request
    // never expires, so `offered` says so in words instead of a timer.
    await this.notifier.offered(sessionId, instructorId, null);

    return offer;
  }

  /** Moves a session to the next candidate, or leaves it for admin. */
  async cascade(sessionId: string) {
    const session = await this.prisma.bookingSession.findUnique({
      where: { id: sessionId },
      select: { id: true, status: true, bookingId: true, instructorId: true },
    });

    if (!session || session.instructorId) return null;

    // Mark it as needing reassignment so it shows in the admin queue even if
    // the next offer cannot be made.
    if (session.status === 'CONFIRMED') {
      await this.prisma.bookingSession.update({
        where: { id: sessionId },
        data: { status: 'REASSIGNMENT_NEEDED' },
      });
    }

    return this.offerNextCandidate(sessionId).catch((error) => {
      this.logger.error(
        `Cascade failed for session ${sessionId}`,
        error instanceof Error ? error.stack : String(error),
      );
      return null;
    });
  }
}

const summarise = (
  rejected: Array<{ instructorId: string; reason: RejectionReason }>,
): string => {
  const counts = new Map<string, number>();
  for (const r of rejected) {
    counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  }
  return [...counts.entries()].map(([k, v]) => `${k}=${v}`).join(' ') || 'none';
};
