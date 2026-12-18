/**
 * Forward-only migrations. Each entry is applied exactly once in order and the
 * schema version is stored in SQLite's user_version. Never edit an applied
 * migration; append a new one.
 */
import type { DB } from './connection';
import { isValidTimeZone, utcIsoToCentreLocalIso } from '@shared/domain/timezone';

export interface Migration {
  version: number;
  name: string;
  sql: string;
  /** Optional data step executed in the same transaction as the SQL. */
  run?: (db: DB) => void;
  /**
   * Rebuild a table that other tables reference. The runner runs this migration
   * with `foreign_keys=OFF` and its own transaction, then checks every
   * reference again before it commits.
   */
  foreignKeysOff?: boolean;
}

/**
 * B-F (phase 9): the pre-1.3.0 rows were written as UTC ISO strings. They are
 * converted with the CENTRE zone stored in settings (never the OS `localtime`,
 * which is wrong on a UTC build host), and only rows whose `Z` suffix proves
 * them UTC are touched — everything else is left alone rather than guessed.
 */
const LEGACY_UTC_COLUMNS: { table: string; column: string }[] = [
  { table: 'payments', column: 'created_at' },
  { table: 'payments', column: 'cancelled_at' },
  { table: 'logs', column: 'at' },
  { table: 'handout_operations', column: 'at' },
];

function centreTimeZone(db: DB): string {
  const row = db.prepare("SELECT value_json FROM settings WHERE key='general.timezone'").get() as
    | { value_json: string }
    | undefined;
  if (row) {
    try {
      const parsed: unknown = JSON.parse(row.value_json);
      if (typeof parsed === 'string' && isValidTimeZone(parsed)) return parsed;
    } catch {
      // an unreadable setting falls back to the default centre zone
    }
  }
  return 'Africa/Cairo';
}

function convertLegacyUtcTimestamps(db: DB): void {
  const zone = centreTimeZone(db);
  for (const { table, column } of LEGACY_UTC_COLUMNS) {
    const rows = db
      .prepare(`SELECT rowid AS id, "${column}" AS value FROM "${table}" WHERE "${column}" LIKE '%Z'`)
      .all() as { id: number; value: string }[];
    const update = db.prepare(`UPDATE "${table}" SET "${column}"=? WHERE rowid=?`);
    for (const entry of rows) {
      const local = utcIsoToCentreLocalIso(zone, entry.value);
      if (local) update.run(local, entry.id);
    }
  }
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'init',
    sql: `
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','secretary')),
  password_hash TEXT,
  pin_hash TEXT,
  pin_length INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE user_permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  permission_key TEXT NOT NULL,
  allowed INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, permission_key)
);

CREATE TABLE grades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  subscription_price_cents INTEGER NOT NULL DEFAULT 0,
  session_price_cents INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_normalized TEXT NOT NULL,
  phone TEXT,
  grade_id INTEGER REFERENCES grades(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  photo_path TEXT,
  notes TEXT,
  registered_at TEXT NOT NULL,
  archived_at TEXT,
  archived_by INTEGER REFERENCES users(id)
);
CREATE INDEX ix_students_code ON students(code);
CREATE INDEX ix_students_name_norm ON students(name_normalized);
CREATE INDEX ix_students_grade ON students(grade_id);

CREATE TABLE groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  grade_id INTEGER NOT NULL REFERENCES grades(id),
  days_json TEXT NOT NULL DEFAULT '[]',
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived'))
);

CREATE TABLE student_group_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id),
  group_id INTEGER NOT NULL REFERENCES groups(id),
  from_date TEXT NOT NULL,
  to_date TEXT
);
CREATE UNIQUE INDEX ux_sga_active ON student_group_assignments(student_id) WHERE to_date IS NULL;
CREATE INDEX ix_sga_group ON student_group_assignments(group_id);

CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER REFERENCES groups(id),
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'regular' CHECK (kind IN ('regular','extra_linked','extra_open')),
  no_roster INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming','running','finished','cancelled')),
  started_at TEXT,
  started_by INTEGER REFERENCES users(id),
  ended_at TEXT,
  ended_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_sessions_date ON sessions(date);
CREATE INDEX ix_sessions_group ON sessions(group_id);
CREATE UNIQUE INDEX ux_sessions_group_slot ON sessions(group_id, date, start_time) WHERE status != 'cancelled' AND group_id IS NOT NULL;

CREATE TABLE session_roster (
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  PRIMARY KEY (session_id, student_id)
);

CREATE TABLE attendances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id),
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  status TEXT NOT NULL CHECK (status IN ('present','absent','late')),
  type TEXT NOT NULL DEFAULT 'regular' CHECK (type IN ('regular','makeup')),
  makes_up_session_id INTEGER REFERENCES sessions(id),
  auto_generated INTEGER NOT NULL DEFAULT 0,
  recorded_by INTEGER REFERENCES users(id),
  recorded_at TEXT,
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT
);
CREATE UNIQUE INDEX ux_attendances_active ON attendances(session_id, student_id) WHERE cancelled_at IS NULL;
CREATE INDEX ix_attendances_session ON attendances(session_id);
CREATE INDEX ix_attendances_student ON attendances(student_id, recorded_at);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id),
  receipt_no INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('subscription','handout')),
  period_month TEXT,
  sessions_count INTEGER,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  is_custom INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT
);
CREATE INDEX ix_payments_student ON payments(student_id, period_month);
CREATE INDEX ix_payments_created ON payments(created_at);
CREATE INDEX ix_payments_receipt ON payments(receipt_no);
CREATE UNIQUE INDEX ux_payments_month_active ON payments(student_id, period_month) WHERE kind='subscription' AND period_month IS NOT NULL AND status='active';

CREATE TABLE exemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id),
  type TEXT NOT NULL CHECK (type IN ('full','percent')),
  percent INTEGER,
  from_month TEXT NOT NULL,
  to_month TEXT,
  reason TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT
);
CREATE INDEX ix_exemptions_student ON exemptions(student_id, from_month, to_month);

CREATE TABLE handout_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE handouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  grade_id INTEGER NOT NULL REFERENCES grades(id),
  category_id INTEGER NOT NULL REFERENCES handout_categories(id),
  price_cents INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE handout_operations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id),
  handout_id INTEGER NOT NULL REFERENCES handouts(id),
  action TEXT NOT NULL CHECK (action IN ('reserve','pay','deliver')),
  payment_id INTEGER REFERENCES payments(id),
  status TEXT NOT NULL CHECK (status IN ('reserved','paid','delivered')),
  amount_cents INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER REFERENCES users(id),
  at TEXT NOT NULL,
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT
);
CREATE INDEX ix_handout_ops_student ON handout_operations(student_id, at);
CREATE INDEX ix_handout_ops_handout ON handout_operations(handout_id);

CREATE TABLE exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  grade_id INTEGER NOT NULL REFERENCES grades(id),
  group_id INTEGER REFERENCES groups(id),
  max_degree REAL NOT NULL,
  pass_degree REAL,
  date TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE exam_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL REFERENCES exams(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  degree REAL NOT NULL,
  entered_by INTEGER REFERENCES users(id),
  entered_at TEXT NOT NULL,
  updated_at TEXT,
  UNIQUE (exam_id, student_id)
);
CREATE INDEX ix_scores_student ON exam_scores(student_id);

CREATE TABLE expense_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  icon TEXT NOT NULL DEFAULT 'other',
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES expense_categories(id),
  amount_cents INTEGER NOT NULL,
  note TEXT,
  date TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  edited_by INTEGER REFERENCES users(id),
  edited_at TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT
);
CREATE INDEX ix_expenses_date ON expenses(date);

CREATE TABLE licenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  activation_key TEXT NOT NULL,
  issued_at TEXT,
  expires_at TEXT,
  status TEXT NOT NULL,
  last_check_at TEXT
);

CREATE TABLE logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  details_json TEXT,
  user_id INTEGER REFERENCES users(id),
  at TEXT NOT NULL
);
CREATE INDEX ix_logs_at ON logs(at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);

CREATE TABLE analytics_students (
  student_id INTEGER PRIMARY KEY REFERENCES students(id),
  avg_degree_pct REAL,
  attendance_rate REAL,
  score REAL,
  risk TEXT,
  risk_reasons TEXT,
  commitment_rate REAL,
  updated_at TEXT NOT NULL
);

CREATE TABLE analytics_groups (
  group_id INTEGER PRIMARY KEY REFERENCES groups(id),
  avg_degree_pct REAL,
  attendance_rate REAL,
  score REAL,
  risk TEXT,
  risk_reasons TEXT,
  students_count INTEGER,
  stddev REAL,
  trend TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE backups_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL,
  size INTEGER NOT NULL,
  at TEXT NOT NULL,
  status TEXT NOT NULL,
  integrity_ok INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
    `,
  },
  {
    version: 2,
    name: 'attendance-recorded-index',
    sql: `
CREATE INDEX IF NOT EXISTS ix_attendances_recorded ON attendances(recorded_at);
    `,
  },
  {
    version: 3,
    name: 'groups-created-at',
    sql: `
ALTER TABLE groups ADD COLUMN created_at TEXT NOT NULL DEFAULT '2000-01-01';
UPDATE groups
   SET created_at = COALESCE((SELECT MIN(ss.date) FROM sessions ss WHERE ss.group_id = groups.id), '2000-01-01')
 WHERE created_at = '2000-01-01';
    `,
  },
  {
    version: 4,
    name: 'expense-categories-sort',
    sql: `
ALTER TABLE expense_categories ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
UPDATE expense_categories SET sort = id;
    `,
  },
  {
    version: 5,
    name: 'phase8-repair',
    sql: `
-- N-02: makes_up_session_id is a FK to sessions(id) but the old code stored an
-- attendance id. Convert each value to the session of that absence.
UPDATE attendances
   SET makes_up_session_id = (SELECT src.session_id FROM attendances src WHERE src.id = attendances.makes_up_session_id)
 WHERE makes_up_session_id IS NOT NULL
   AND EXISTS (
     SELECT 1 FROM attendances src
      WHERE src.id = attendances.makes_up_session_id AND src.student_id = attendances.student_id
   );

-- N-08: payments were written as UTC ISO strings while attendance used local
-- time. The conversion runs in the JS hook of this migration with the CENTER
-- zone from settings, because datetime(..., 'localtime') uses the host zone (B-F).

-- N-15: first-month proration frozen on the student, and pricing snapshot on
-- the payment it produced.
ALTER TABLE students ADD COLUMN billing_start_month TEXT;
ALTER TABLE students ADD COLUMN first_month_method TEXT;
ALTER TABLE students ADD COLUMN first_month_ratio_bp INTEGER;
ALTER TABLE students ADD COLUMN first_month_locked_at TEXT;
ALTER TABLE payments ADD COLUMN list_price_cents INTEGER;
ALTER TABLE payments ADD COLUMN ratio_bp INTEGER;
ALTER TABLE payments ADD COLUMN is_prorated INTEGER NOT NULL DEFAULT 0;

-- N-04: one row per explicit request id, so a double Enter cannot pay twice.
ALTER TABLE payments ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX ux_payments_request ON payments(request_id) WHERE request_id IS NOT NULL;
    `,
    run: convertLegacyUtcTimestamps,
  },
  {
    version: 6,
    name: 'enable-late-registration',
    sql: `
-- ن-01: «تسجيل متأخر» is part of a normal school day. Every database created
-- before 1.2.2 kept the old false default, so the card had no «متأخر» action.
-- Turn it on once; the settings toggle can still turn it off afterwards.
INSERT INTO settings (key, value_json, updated_at)
VALUES ('attendance.allowLate', 'true', datetime('now'))
-- B-F: only when the key is absent. An admin who deliberately turned it off
-- must never have that decision overwritten by a migration (C-049).
ON CONFLICT(key) DO NOTHING;
    `,
  },
  {
    version: 7,
    name: 'student-code-sequence-and-delete',
    sql: `
-- Owner report 4: the code sequence must be independent of codes edited by
-- hand. Seed the counter once from the highest code in the database; from then
-- on only the student-creation path advances it.
INSERT INTO meta (key, value)
SELECT 'students.nextCode', CAST(COALESCE(MAX(code), 1000) + 1 AS TEXT) FROM students
WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key='students.nextCode');

-- Owner report 5: a permanent delete keeps the money rows and anonymises the
-- student, so these two columns record who asked for it and when.
ALTER TABLE students ADD COLUMN deleted_at TEXT;
ALTER TABLE students ADD COLUMN deleted_by INTEGER;

-- Owner report 1: a partial payment must be completable later, so a month can
-- carry more than one active row. The service refuses a month whose recorded
-- total already covers its price, so a duplicate month is still impossible.
DROP INDEX IF EXISTS ux_payments_month_active;
    `,
  },
  {
    version: 8,
    name: 'phase9-payment-integrity',
    sql: `
-- B-A (REPAIR_PHASE9): the request id belongs to the RECEIPT, not to each
-- month row. The unique index on payments.request_id rejected the second row
-- of a 2/3-month receipt (UNIQUE constraint failed: payments.request_id), so
-- the whole receipt rolled back. Move the existing ids into one row per
-- receipt, then drop the index and the column.
CREATE TABLE payment_requests (
  request_id TEXT PRIMARY KEY,
  receipt_no INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
INSERT INTO payment_requests (request_id, receipt_no, created_at)
SELECT request_id, MIN(receipt_no), MIN(created_at)
  FROM payments WHERE request_id IS NOT NULL GROUP BY request_id;

-- B-C: the month guard compares the recorded total with the price recorded on
-- the rows. Legacy subscription rows have no snapshot, so take the recorded
-- unit price (the price at the time) and a full ratio.
UPDATE payments SET list_price_cents = unit_price_cents WHERE list_price_cents IS NULL AND kind='subscription';
UPDATE payments SET ratio_bp = 10000 WHERE ratio_bp IS NULL;

DROP INDEX IF EXISTS ux_payments_request;
ALTER TABLE payments DROP COLUMN request_id;

-- B-C: the database itself refuses a non-custom active subscription row set
-- whose sum exceeds the largest recorded list x ratio price of that month.
-- A custom amount (is_custom=1, admin-only with a written reason) is the
-- explicit override and stays outside the guard.
CREATE TRIGGER trg_payments_month_total
BEFORE INSERT ON payments
WHEN NEW.kind='subscription' AND NEW.status='active' AND NEW.is_custom=0 AND NEW.period_month IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'PAYMENT_MONTH_TOTAL_EXCEEDS_PRICE')
  WHERE (
    COALESCE((SELECT SUM(p.amount_cents) FROM payments p
      WHERE p.student_id=NEW.student_id AND p.period_month=NEW.period_month
        AND p.kind='subscription' AND p.status='active' AND p.is_custom=0), 0)
    + NEW.amount_cents
  ) > (
    -- The month price is the largest recorded snapshot, rounded up to the
    -- configured proration step (a rounded proration may sit one step above
    -- its raw list x ratio). A row without a snapshot is its own price.
    SELECT (
      (MAX(price) + MAX(COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='collection.prorateRounding'), 100), 1) - 1)
      / MAX(COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='collection.prorateRounding'), 100), 1)
    ) * MAX(COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='collection.prorateRounding'), 100), 1)
      FROM (
        SELECT CASE WHEN list_price_cents IS NULL THEN amount_cents
                    ELSE CAST(list_price_cents AS INTEGER) * CAST(COALESCE(ratio_bp,10000) AS INTEGER) / 10000 END AS price
          FROM payments WHERE student_id=NEW.student_id AND period_month=NEW.period_month AND kind='subscription'
        UNION ALL
        SELECT CASE WHEN NEW.list_price_cents IS NULL THEN NEW.amount_cents
                    ELSE CAST(NEW.list_price_cents AS INTEGER) * CAST(COALESCE(NEW.ratio_bp,10000) AS INTEGER) / 10000 END
      )
  );
END;
    `,
  },
  {
    version: 9,
    name: 'followup-kinds',
    sql: `
-- Feature: daily/weekly follow-ups beside exams (docs/plan/FEATURE-FOLLOWUPS.md).
-- A follow-up is the same record shape as an exam, so the whole entry path
-- (roster, code entry, pass degree, export) is reused instead of duplicated.
-- Every existing row is an exam, so no legacy number changes.
-- No uniqueness rule: the teacher decides how many follow-ups a day needs.
ALTER TABLE exams ADD COLUMN kind TEXT NOT NULL DEFAULT 'exam'
  CHECK (kind IN ('exam','daily','weekly'));
CREATE INDEX ix_exams_kind_date ON exams(kind, date);

-- The stored analytics rows keep the follow-up average next to the exam
-- average so a stored row can explain the combined score it holds.
ALTER TABLE analytics_students ADD COLUMN followup_avg_pct REAL;
ALTER TABLE analytics_groups ADD COLUMN followup_avg_pct REAL;
    `,
  },
  {
    version: 10,
    name: 'alert-read-state',
    sql: `
-- SPEC 5 (frame): the bell carries the count of UNREAD alerts. Alerts are
-- computed from live data, so only the dismissal is stored, per user, keyed by
-- the deterministic alert id. Two accounts never share it.
CREATE TABLE alert_reads (
  user_id INTEGER NOT NULL REFERENCES users(id),
  alert_key TEXT NOT NULL,
  read_at TEXT NOT NULL,
  PRIMARY KEY (user_id, alert_key)
) WITHOUT ROWID;
CREATE INDEX ix_alert_reads_user ON alert_reads(user_id, read_at);
    `,
  },
  {
    version: 11,
    name: 'student-code-per-grade',
    foreignKeysOff: true,
    sql: `
-- Owner request (2026-12-14): every grade numbers its own students. «أولى ثانوي»
-- can end at 200 and «ثانية ثانوي» starts at 1 (or at «رقم بداية الكود»).
--
-- students.code was UNIQUE for the whole table, and SQLite cannot drop an inline
-- UNIQUE constraint: the table is rebuilt with UNIQUE (grade_id, code). The
-- runner disables FK enforcement for this step and verifies every reference
-- afterwards, so attendance/payments rows keep pointing at the same ids.
CREATE TABLE students_v11 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code INTEGER NOT NULL,
  name TEXT NOT NULL,
  name_normalized TEXT NOT NULL,
  phone TEXT,
  grade_id INTEGER REFERENCES grades(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  photo_path TEXT,
  notes TEXT,
  registered_at TEXT NOT NULL,
  archived_at TEXT,
  archived_by INTEGER REFERENCES users(id),
  billing_start_month TEXT,
  first_month_method TEXT,
  first_month_ratio_bp INTEGER,
  first_month_locked_at TEXT,
  deleted_at TEXT,
  deleted_by INTEGER,
  UNIQUE (grade_id, code)
);
INSERT INTO students_v11 (id, code, name, name_normalized, phone, grade_id, status, photo_path, notes,
  registered_at, archived_at, archived_by, billing_start_month, first_month_method, first_month_ratio_bp,
  first_month_locked_at, deleted_at, deleted_by)
SELECT id, code, name, name_normalized, phone, grade_id, status, photo_path, notes,
  registered_at, archived_at, archived_by, billing_start_month, first_month_method, first_month_ratio_bp,
  first_month_locked_at, deleted_at, deleted_by
FROM students;
DROP TABLE students;
ALTER TABLE students_v11 RENAME TO students;
CREATE INDEX ix_students_code ON students(code);
CREATE INDEX ix_students_name_norm ON students(name_normalized);
CREATE INDEX ix_students_grade ON students(grade_id);
CREATE INDEX ix_students_grade_code ON students(grade_id, code);

-- One counter per grade, seeded after the highest code that grade already uses
-- so no existing number is handed out twice. A grade with no students starts
-- from «رقم بداية الكود» at the moment the first student is created.
INSERT OR REPLACE INTO meta (key, value)
SELECT 'students.nextCode.' || CAST(grade_id AS TEXT), CAST(MAX(code) + 1 AS TEXT)
  FROM students WHERE grade_id IS NOT NULL AND code > 0 GROUP BY grade_id;

-- A student without a grade keeps the old key.
INSERT OR REPLACE INTO meta (key, value)
SELECT 'students.nextCode', CAST(COALESCE(MAX(code), 1000) + 1 AS TEXT)
  FROM students WHERE grade_id IS NULL AND code > 0;
    `,
  },
  {
    version: 12,
    name: 'session-notes',
    sql: `
-- Owner improvement (2026-12-17): a session can carry a note (what was explained
-- or the homework). The archive's document icon now reflects a real note
-- instead of a cancelled or makeup registration. Existing sessions keep NULL.
ALTER TABLE sessions ADD COLUMN notes TEXT;
    `,
  },
  {
    version: 13,
    name: 'exam-time',
    sql: `
-- Owner request: exams and follow-ups can carry a time of day. A record without
-- a time stays visible for the whole of its date; a past date/time hides it from
-- the score-entry selector while every score is kept.
ALTER TABLE exams ADD COLUMN time TEXT;
    `,
  },
];
