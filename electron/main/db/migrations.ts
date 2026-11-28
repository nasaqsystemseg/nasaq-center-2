/**
 * Forward-only migrations. Each entry is applied exactly once in order and the
 * schema version is stored in SQLite's user_version. Never edit an applied
 * migration; append a new one.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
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
-- time. Move the stored rows to the local (center) clock so day/month buckets
-- match; the 'Z' suffix is the marker of the old format.
UPDATE payments SET created_at = replace(datetime(created_at, 'localtime'), ' ', 'T') WHERE created_at LIKE '%Z';
UPDATE payments SET cancelled_at = replace(datetime(cancelled_at, 'localtime'), ' ', 'T') WHERE cancelled_at LIKE '%Z';
UPDATE logs SET at = replace(datetime(at, 'localtime'), ' ', 'T') WHERE at LIKE '%Z';
UPDATE handout_operations SET at = replace(datetime(at, 'localtime'), ' ', 'T') WHERE at LIKE '%Z';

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
ON CONFLICT(key) DO UPDATE SET value_json='true', updated_at=datetime('now');
    `,
  },
];
