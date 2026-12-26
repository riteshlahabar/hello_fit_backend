import type { Prisma } from '../../generated/prisma/client';

/**
 * What the words in the search box may match: the trainer's name, a skill, or
 * the name of a service they teach. Never with regard to capitals.
 *
 * Only ever added to `PUBLIC_PROVIDER` and the other filters, never in place of
 * them. `offering` is the offering filter those use, so a service matches by
 * name only when it is published for that trainer, and is the one the category
 * and the price are judged on too.
 */
export function textWhere(
  words: string,
  offering: Prisma.InstructorServiceWhereInput,
  skilled: string[],
): Prisma.InstructorProfileWhereInput {
  const named = { contains: words, mode: 'insensitive' } as const;

  return {
    OR: [
      { name: named },
      { id: { in: skilled } },
      {
        instructorServices: {
          some: {
            ...offering,
            service: {
              ...(offering.service as Prisma.ServiceWhereInput),
              name: named,
            },
          },
        },
      },
    ],
  };
}

/**
 * The trainers with a skill like `words`. Prisma compares the items of a list
 * only exactly, so this one is SQL; `words` is a bound parameter, and `strpos`
 * gives `%` and `_` no meaning. It decides nothing about who is shown.
 */
export async function idsBySkill(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  words: string,
): Promise<string[]> {
  const rows = await db.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM instructor_profiles
    WHERE deleted_at IS NULL AND status = 'ACTIVE'
      AND EXISTS (
        SELECT 1 FROM unnest(specialisations) AS skill
        WHERE strpos(lower(skill), lower(${words})) > 0
      )`;
  return rows.map((row) => row.id);
}
