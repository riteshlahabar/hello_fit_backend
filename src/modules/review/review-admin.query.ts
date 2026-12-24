import type { Prisma } from '../../generated/prisma/client';
import type { ListReviewsQueryDto } from './dto/admin-review.dto';
import { ON_HOME_PAGE } from './review-home.rules';

/** The admin table's filters. The export uses the same ones. */
export function adminReviewWhere(
  query: ListReviewsQueryDto,
): Prisma.ReviewWhereInput {
  return {
    deletedAt: null,
    // The two admin screens are this filter. Without it the internal
    // instructor-to-customer review, and its confidential note, would
    // surface on the customer-review screen.
    ...(query.direction && { direction: query.direction }),
    ...(query.state && { state: query.state }),
    ...(query.rating && { overallRating: query.rating }),
    ...(query.q && {
      booking: { code: { contains: query.q, mode: 'insensitive' } },
    }),
    ...(query.onHomePage === true && { AND: [ON_HOME_PAGE] }),
    ...(query.onHomePage === false && { NOT: ON_HOME_PAGE }),
  };
}

/** Newest first unless asked. The id breaks ties, so no row repeats on page 2. */
export function adminReviewOrder(
  query: ListReviewsQueryDto,
): Prisma.ReviewOrderByWithRelationInput[] {
  const dir = query.sortDir ?? 'desc';
  const newest = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];

  switch (query.sortBy) {
    case 'rating':
      return [{ overallRating: dir }, ...newest];
    case 'state':
      return [{ state: dir }, ...newest];
    case 'service':
      return [{ session: { service: { name: dir } } }, ...newest];
    case 'booking':
      return [{ booking: { code: dir } }, ...newest];
    default:
      return [{ createdAt: dir }, { id: dir }];
  }
}
