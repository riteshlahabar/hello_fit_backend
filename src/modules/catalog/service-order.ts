import type { Prisma } from '../../generated/prisma/client';

/**
 * The order a customer is offered services in: cheapest first, name as the
 * tie-break (client, 22-12-2026). Sorted in SQL because `basePrice` reaches a
 * client as a string, where "1000" sorts before "800". Both clients keep the
 * order they are sent. The admin list has its own order.
 */
export const SERVICE_PRICE_ORDER: Prisma.ServiceOrderByWithRelationInput[] = [
  { basePrice: 'asc' },
  { name: 'asc' },
];

/** The same order over one trainer's offerings. */
export const OFFERING_PRICE_ORDER: Prisma.InstructorServiceOrderByWithRelationInput[] =
  SERVICE_PRICE_ORDER.map((service) => ({ service }));
