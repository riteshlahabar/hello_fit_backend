import { Injectable, NotFoundException } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { haversineKm } from '../../common/geo/distance';
import { sessionGapOf } from '../availability/session-gap';
import { rankCandidates, type Candidate } from './matching.calculator';
import {
  SessionMatchingRepository,
  type SessionForMatching,
} from './session-matching.repository';

/** Who can take a session: gathers the facts and has the calculator rank them. */
@Injectable()
export class SessionMatchingService {
  constructor(
    private readonly repo: SessionMatchingRepository,
    private readonly settings: SettingsService,
  ) {}

  /** Candidate list with scores, for the admin "who can take this?" screen. */
  async candidatesFor(sessionId: string) {
    const session = await this.loadSessionForMatching(sessionId);
    const { ranked, rejected } = await this.rankFor(session, []);

    const names = await this.repo.findInstructorCards(
      ranked.map((r) => r.instructorId),
    );

    const byId = new Map(names.map((n) => [n.id, n]));

    return {
      eligible: ranked.map((r) => ({ ...r, instructor: byId.get(r.instructorId) })),
      rejected,
    };
  }

  async loadSessionForMatching(sessionId: string) {
    const session = await this.repo.findSession(sessionId);

    if (!session) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Session not found',
      });
    }

    return session;
  }

  /**
   * Builds the Candidate list from the database and hands it to the pure
   * matching calculator. All the policy lives in the calculator; this method
   * only gathers facts.
   */
  async rankFor(
    session: SessionForMatching,
    excludeInstructorIds: string[],
  ) {
    const policy = this.settings.get('assignment');
    const scheduling = this.settings.get('scheduling');
    const preferences = (session.booking.preferences ?? {}) as {
      language?: string;
      gender?: string;
    };

    const rows = await this.repo.findInstructors(session, excludeInstructorIds);

    const history = await this.repo.countCompletedByInstructor(
      session.booking.customerId,
    );

    const historyById = new Map(
      history.map((h) => [h.instructorId as string, h._count._all]),
    );

    const addressPoint =
      session.address.lat !== null && session.address.lng !== null
        ? { lat: Number(session.address.lat), lng: Number(session.address.lng) }
        : null;

    const candidates: Candidate[] = rows.map((row) => {
      const buffer = sessionGapOf(row.sessionGapMin, scheduling);

      const hasClash = row.bookingSessions.some(
        (busy) =>
          session.fromMinute - buffer < busy.toMinute &&
          busy.fromMinute - buffer < session.toMinute,
      );

      const availabilityCovers = row.availabilityRules.some(
        (rule) =>
          rule.startMinute <= session.fromMinute &&
          rule.endMinute >= session.toMinute,
      );

      // With no coordinates on either side, distance cannot be scored, so the
      // teacher's own radius is used as a neutral value rather than excluding
      // them outright.
      const distanceKm =
        addressPoint && row.homeBaseLat !== null && row.homeBaseLng !== null
          ? haversineKm(addressPoint, {
              lat: Number(row.homeBaseLat),
              lng: Number(row.homeBaseLng),
            })
          : 0;

      return {
        instructorId: row.id,
        isActive: row.status === 'ACTIVE',
        kycVerified: row.kycStatus === 'VERIFIED',
        offersService: row.instructorServices.length > 0,
        servesArea: row.instructorServiceAreas.length > 0,
        availabilityCovers,
        hasClash,
        onLeave: row.leaves.length > 0,
        sessionsToday: row.bookingSessions.length,
        dailySessionCap: row.dailySessionCap,
        distanceKm,
        travelRadiusKm: row.travelRadiusKm,
        ratingAvg: Number(row.ratingAvg),
        ratingCount: row.ratingCount,
        reliabilityScore: Number(row.reliabilityScore),
        languages: row.languages,
        gender: row.gender,
        pastSessionsWithCustomer: historyById.get(row.id) ?? 0,
      };
    });

    return rankCandidates(
      candidates,
      {
        preferredLanguage: preferences.language,
        preferredGender: preferences.gender,
      },
      policy,
    );
  }
}
