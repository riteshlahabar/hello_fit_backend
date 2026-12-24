/**
 * `mig 20261224100000_slot_step_15`, run against every shape the saved
 * `scheduling` row can have. Each case sits in its own transaction that is
 * always rolled back, so the real settings row is never changed.
 */
import { readFileSync } from 'node:fs';

const SQL = readFileSync(
  new URL('../prisma/migrations/20261224100000_slot_step_15/migration.sql', import.meta.url),
  'utf8',
);
const KEY = { key: 'scheduling' };

/** jsonb keeps its own key order, so two values compare by sorted entries. */
const entries = (value) =>
  Object.entries(value ?? {}).sort(([a], [b]) => a.localeCompare(b));

/** The row after the migration, starting from [value]; no row when undefined. */
async function after(db, value) {
  let seen;
  const undo = new Error('rolled back on purpose');

  await db
    .$transaction(async (tx) => {
      await tx.appSetting.deleteMany({ where: KEY });
      if (value !== undefined) await tx.appSetting.create({ data: { ...KEY, value } });
      await tx.$executeRawUnsafe(SQL);
      seen = (await tx.appSetting.findUnique({ where: KEY }))?.value ?? null;
      throw undo;
    })
    .catch((error) => {
      if (error !== undo) throw error;
    });

  return seen;
}

export async function assertSlotStepMigration(s) {
  s.section('the migration moves a stored 30 to 15 and nothing else');
  const others = { maxAdvanceDays: 45, minLeadTimeMinutes: 30, openWhenNoRules: true };

  await s.cleanup(async (db) => {
    const before = await db.appSetting.findUnique({ where: KEY });
    const at = (step) => ({ ...others, slotGranularityMin: step });

    s.check('30 -> 15, the rest kept', entries(await after(db, at(30))), entries(at(15)));
    s.check('20 is left alone', entries(await after(db, at(20))), entries(at(20)));
    s.check('no key stays no key', entries(await after(db, others)), entries(others));
    s.check('no row stays no row', await after(db, undefined), null);
    s.check('the real row is untouched', await db.appSetting.findUnique({ where: KEY }), before);
  });
}
