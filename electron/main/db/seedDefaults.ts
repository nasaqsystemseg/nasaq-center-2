import { toLocalISO } from '@shared/domain/time';
import type { DB } from '../db/connection';
import type { SettingsService } from '../services/settings';
import { writeLog } from '../services/logs';

export interface SeedOptions {
  now?: Date;
  grades?: boolean;
  categories?: boolean;
  settings?: boolean;
}

const DEFAULT_GRADES = [
  { name: 'الصف الأول الثانوي', short: '1ث', monthly: 50000, session: 5000, sort: 1 },
  { name: 'الصف الثاني الثانوي', short: '2ث', monthly: 55000, session: 5500, sort: 2 },
  { name: 'الصف الثالث الثانوي', short: '3ث', monthly: 60000, session: 6000, sort: 3 },
  { name: 'الصف الأول الإعدادي', short: '1ع', monthly: 40000, session: 4000, sort: 4 },
  { name: 'الصف الثاني الإعدادي', short: '2ع', monthly: 45000, session: 4500, sort: 5 },
  { name: 'الصف الثالث الإعدادي', short: '3ع', monthly: 50000, session: 5000, sort: 6 },
];

/** Idempotent defaults required on a fresh database. Never overwrites user rows. */
export function seedDefaults(db: DB, settings: SettingsService, options: SeedOptions = {}): void {
  const at = toLocalISO(options.now ?? new Date());
  if (options.settings !== false) settings.ensureDefaults();

  if (options.grades !== false) {
    const count = (db.prepare('SELECT COUNT(*) AS n FROM grades').get() as { n: number }).n;
    if (count === 0) {
      const insert = db.prepare(
        'INSERT INTO grades (name, short_name, subscription_price_cents, session_price_cents, sort, active) VALUES (?,?,?,?,?,1)',
      );
      for (const g of DEFAULT_GRADES) insert.run(g.name, g.short, g.monthly, g.session, g.sort);
      writeLog(db, { action: 'seed.grades', entity: 'grades', entityId: null, details: { count: DEFAULT_GRADES.length }, userId: null, at });
    }
  }

  if (options.categories !== false) {
    const expenseCount = (db.prepare('SELECT COUNT(*) AS n FROM expense_categories').get() as { n: number }).n;
    if (expenseCount === 0) {
      const insert = db.prepare('INSERT INTO expense_categories (name, icon, active, sort) VALUES (?,?,1,?)');
      const defaults = [
        ['إيجار', 'rent'],
        ['كهرباء', 'electricity'],
        ['أدوات', 'tools'],
        ['مرتبات', 'salaries'],
        ['أخرى', 'other'],
      ] as const;
      defaults.forEach(([name, icon], index) => insert.run(name, icon, index + 1));
    }
    const handoutCount = (db.prepare('SELECT COUNT(*) AS n FROM handout_categories').get() as { n: number }).n;
    if (handoutCount === 0) {
      const insert = db.prepare('INSERT INTO handout_categories (name, active) VALUES (?,1)');
      for (const name of ['شرح', 'مراجعة', 'امتحان']) insert.run(name);
    }
  }
}
