import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { haversineKm } from '../../common/geo/distance';
import { todayCalendar } from '../../common/dates/calendar';
import { isStartableByTrainer } from '../trainer-app/trainer-view';
import { SessionCodeLock } from './session-code.lock';
import { startRefusal } from './session-code.rules';
import { SessionOwnershipService } from './session-ownership.service';
import { SessionStartService } from './session-start.service';

/** How close the teacher must be for the geo-fence to pass (spec 3.4). */
const GEOFENCE_METRES = 300;

/** The geo-fenced check-in that starts a session. */
@Injectable()
export class SessionCheckInService {
  private readonly logger = new Logger('SessionService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: SessionOwnershipService,
    private readonly starts: SessionStartService,
    private readonly codes: SessionCodeLock,
  ) {}

  /**
   * OTP check-in at the customer's door. A geo-fence mismatch does not block
   * check-in — the teacher may legitimately be in a basement or the GPS may
   * be poor — but it requires a reason and is flagged to operations.
   */
  async checkIn(
    instructorId: string,
    sessionId: string,
    input: { otp: string; lat?: number; lng?: number; overrideReason?: string },
  ) {
    const session = await this.ownership.requireOwnSession(instructorId, sessionId, {
      address: { select: { lat: true, lng: true } },
    });

    if (!['ASSIGNED', 'EN_ROUTE'].includes(session.status)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot check in from status ${session.status}`,
      });
    }

    const today = todayCalendar();
    if (!isStartableByTrainer(session.status, session.sessionDate, today)) {
      throw startRefusal(session, today);
    }

    const existing = await this.prisma.checkIn.findUnique({
      where: { sessionId },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException({
        code: ErrorCode.DUPLICATE_RESOURCE,
        message: 'Already checked in for this session',
      });
    }

    await this.codes.check(
      session.id,
      'Start OTP',
      session.checkInOtp,
      input.otp,
    );

    const address = (session as { address?: { lat: unknown; lng: unknown } })
      .address;

    const distanceKm =
      input.lat !== undefined &&
      input.lng !== undefined &&
      address?.lat != null &&
      address?.lng != null
        ? haversineKm(
            { lat: input.lat, lng: input.lng },
            { lat: Number(address.lat), lng: Number(address.lng) },
          )
        : null;

    const geoVerified =
      distanceKm !== null && distanceKm * 1000 <= GEOFENCE_METRES;

    if (!geoVerified && !input.overrideReason) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'You appear to be away from the customer address. Provide a reason to check in anyway.',
        details: { distanceKm },
      });
    }

    const { checkIn: result, lateMinutes } = await this.starts.begin({
      session,
      instructorId,
      reason: 'Checked in',
      remark: geoVerified
        ? null
        : `Geo-fence mismatch (${distanceKm ?? 'no fix'} km): ${input.overrideReason}`,
      location: {
        checkInLat: input.lat,
        checkInLng: input.lng,
        geoVerified,
        overrideReason: geoVerified ? null : input.overrideReason,
      },
    });

    if (!geoVerified) {
      this.logger.warn(
        `Session ${sessionId}: check-in outside geo-fence (${distanceKm ?? 'no fix'} km) — flagged for ops`,
      );
    }

    return { ...result, lateMinutes, geoVerified, distanceKm };
  }
}
