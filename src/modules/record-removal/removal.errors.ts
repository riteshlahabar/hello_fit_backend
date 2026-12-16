import { ConflictException, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';

export const notFound = (what: string) =>
  new NotFoundException({
    code: ErrorCode.NOT_FOUND,
    message: `${what} not found`,
  });

/** The client's wording: bookings go first, then the account. */
export function refuseIfBooked(what: string, bookings: number): void {
  if (bookings === 0) return;
  throw new ConflictException({
    code: ErrorCode.FOREIGN_KEY_VIOLATION,
    message: `This ${what} has ${bookings} booking(s). First delete the bookings, then delete the ${what}.`,
  });
}

export function refuseIfOpen(sessions: number): void {
  if (sessions === 0) return;
  throw new ConflictException({
    code: ErrorCode.FOREIGN_KEY_VIOLATION,
    message: `This booking has ${sessions} open session(s). First cancel the booking, then delete it.`,
  });
}

/** Names every blocker at once, so the admin can clear them in one pass. */
export function refuseIfHeld(what: string, blockers: string[]): void {
  if (blockers.length === 0) return;
  throw new ConflictException({
    code: ErrorCode.FOREIGN_KEY_VIOLATION,
    message: `Cannot delete: this ${what} still has ${blockers.join(', ')}.`,
  });
}
