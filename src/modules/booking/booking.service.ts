import { Injectable } from '@nestjs/common';
import { AdminBookingsService } from './admin-bookings.service';
import { BookingCreateService } from './booking-create.service';
import { BookingPaymentService } from './booking-payment.service';
import { BookingReviveService } from './booking-revive.service';
import { BookingQuoteService } from './booking-quote.service';
import { CustomerBookingsService } from './customer-bookings.service';
import type { PaidSession } from './mark-paid';
import type { Prisma } from '../../generated/prisma/client';
import type { CreateBookingDto, QuoteBookingDto } from './dto/booking.dto';
import type { ListBookingsQueryDto } from './dto/admin-booking.dto';

/**
 * What the rest of the app injects for bookings. No rules here: each call
 * goes to the one service that owns it, and the comments live there.
 */
@Injectable()
export class BookingService {
  constructor(
    private readonly quotes: BookingQuoteService,
    private readonly creates: BookingCreateService,
    private readonly payments: BookingPaymentService,
    private readonly revival: BookingReviveService,
    private readonly customerSide: CustomerBookingsService,
    private readonly adminSide: AdminBookingsService,
  ) {}

  quote(customerId: string, dto: QuoteBookingDto) {
    return this.quotes.quote(customerId, dto);
  }

  create(customerId: string, dto: CreateBookingDto) {
    return this.creates.create(customerId, dto);
  }

  confirmPayment(
    bookingId: string,
    actorId: string,
    actorType: 'ADMIN' | 'SYSTEM',
    invoiceNo?: string,
  ) {
    return this.payments.confirmPayment(
      bookingId,
      actorId,
      actorType,
      invoiceNo,
    );
  }

  offerPaidSessions(
    booking: { id: string; code: string },
    sessions: PaidSession[],
    invoiceNo?: string,
  ) {
    return this.payments.offerPaidSessions(booking, sessions, invoiceNo);
  }

  reviveReleased(tx: Prisma.TransactionClient, bookingId: string) {
    return this.revival.revive(tx, bookingId);
  }

  listForCustomer(
    customerId: string,
    filter: { status?: 'upcoming' | 'completed' | 'cancelled' },
  ) {
    return this.customerSide.listForCustomer(customerId, filter);
  }

  getForCustomer(customerId: string, bookingId: string) {
    return this.customerSide.getForCustomer(customerId, bookingId);
  }

  listForAdmin(query: ListBookingsQueryDto) {
    return this.adminSide.listForAdmin(query);
  }

  getForAdmin(bookingId: string) {
    return this.adminSide.getForAdmin(bookingId);
  }
}
