import { sqliteTable, integer, text, real, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role', { enum: ['admin', 'secretary'] }).notNull(),
  passwordHash: text('password_hash'),
  pinHash: text('pin_hash'),
  pinLength: integer('pin_length'),
  status: text('status', { enum: ['active', 'disabled'] }).notNull().default('active'),
  lastLoginAt: text('last_login_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const userPermissions = sqliteTable('user_permissions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id),
  permissionKey: text('permission_key').notNull(),
  allowed: integer('allowed').notNull().default(0),
});

export const grades = sqliteTable('grades', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  subscriptionPriceCents: integer('subscription_price_cents').notNull().default(0),
  sessionPriceCents: integer('session_price_cents').notNull().default(0),
  sort: integer('sort').notNull().default(0),
  active: integer('active').notNull().default(1),
});

export const students = sqliteTable(
  'students',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    code: integer('code').notNull().unique(),
    name: text('name').notNull(),
    nameNormalized: text('name_normalized').notNull(),
    phone: text('phone'),
    gradeId: integer('grade_id').references(() => grades.id),
    status: text('status', { enum: ['active', 'paused', 'archived'] }).notNull().default('active'),
    photoPath: text('photo_path'),
    notes: text('notes'),
    registeredAt: text('registered_at').notNull(),
    archivedAt: text('archived_at'),
    archivedBy: integer('archived_by').references(() => users.id),
  },
  (t) => [index('ix_students_code').on(t.code), index('ix_students_name_norm').on(t.nameNormalized), index('ix_students_grade').on(t.gradeId)],
);

export const groups = sqliteTable('groups', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  gradeId: integer('grade_id').notNull().references(() => grades.id),
  daysJson: text('days_json').notNull().default('[]'),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  capacity: integer('capacity').notNull().default(30),
  status: text('status', { enum: ['active', 'archived'] }).notNull().default('active'),
});

export const studentGroupAssignments = sqliteTable(
  'student_group_assignments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    studentId: integer('student_id').notNull().references(() => students.id),
    groupId: integer('group_id').notNull().references(() => groups.id),
    fromDate: text('from_date').notNull(),
    toDate: text('to_date'),
  },
  (t) => [uniqueIndex('ux_sga_active').on(t.studentId).where(sql`to_date IS NULL`)],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    groupId: integer('group_id').references(() => groups.id),
    date: text('date').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    kind: text('kind', { enum: ['regular', 'extra_linked', 'extra_open'] }).notNull().default('regular'),
    noRoster: integer('no_roster').notNull().default(0),
    status: text('status', { enum: ['upcoming', 'running', 'finished', 'cancelled'] }).notNull().default('upcoming'),
    startedAt: text('started_at'),
    startedBy: integer('started_by').references(() => users.id),
    endedAt: text('ended_at'),
    endedBy: integer('ended_by').references(() => users.id),
    cancelledAt: text('cancelled_at'),
    cancelledBy: integer('cancelled_by').references(() => users.id),
    cancelReason: text('cancel_reason'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('ix_sessions_date').on(t.date), index('ix_sessions_group').on(t.groupId)],
);

export const sessionRoster = sqliteTable('session_roster', {
  sessionId: integer('session_id').notNull().references(() => sessions.id),
  studentId: integer('student_id').notNull().references(() => students.id),
});

export const attendances = sqliteTable(
  'attendances',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    studentId: integer('student_id').notNull().references(() => students.id),
    sessionId: integer('session_id').notNull().references(() => sessions.id),
    status: text('status', { enum: ['present', 'absent', 'late'] }).notNull(),
    type: text('type', { enum: ['regular', 'makeup'] }).notNull().default('regular'),
    makesUpSessionId: integer('makes_up_session_id').references(() => sessions.id),
    autoGenerated: integer('auto_generated').notNull().default(0),
    recordedBy: integer('recorded_by').references(() => users.id),
    recordedAt: text('recorded_at'),
    cancelledAt: text('cancelled_at'),
    cancelledBy: integer('cancelled_by').references(() => users.id),
    cancelReason: text('cancel_reason'),
  },
  (t) => [index('ix_attendances_session').on(t.sessionId)],
);

export const payments = sqliteTable(
  'payments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    studentId: integer('student_id').notNull().references(() => students.id),
    receiptNo: integer('receipt_no').notNull(),
    kind: text('kind', { enum: ['subscription', 'handout'] }).notNull(),
    periodMonth: text('period_month'),
    sessionsCount: integer('sessions_count'),
    unitPriceCents: integer('unit_price_cents').notNull().default(0),
    amountCents: integer('amount_cents').notNull().default(0),
    isCustom: integer('is_custom').notNull().default(0),
    note: text('note'),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: text('created_at').notNull(),
    status: text('status', { enum: ['active', 'cancelled'] }).notNull().default('active'),
    cancelledAt: text('cancelled_at'),
    cancelledBy: integer('cancelled_by').references(() => users.id),
    cancelReason: text('cancel_reason'),
  },
  (t) => [index('ix_payments_student').on(t.studentId, t.periodMonth), index('ix_payments_created').on(t.createdAt)],
);

export const exemptions = sqliteTable('exemptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  studentId: integer('student_id').notNull().references(() => students.id),
  type: text('type', { enum: ['full', 'percent'] }).notNull(),
  percent: integer('percent'),
  fromMonth: text('from_month').notNull(),
  toMonth: text('to_month'),
  reason: text('reason').notNull(),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  status: text('status', { enum: ['active', 'cancelled'] }).notNull().default('active'),
  cancelledAt: text('cancelled_at'),
  cancelledBy: integer('cancelled_by').references(() => users.id),
  cancelReason: text('cancel_reason'),
});

export const handoutCategories = sqliteTable('handout_categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  active: integer('active').notNull().default(1),
});

export const handouts = sqliteTable('handouts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  gradeId: integer('grade_id').notNull().references(() => grades.id),
  categoryId: integer('category_id').notNull().references(() => handoutCategories.id),
  priceCents: integer('price_cents').notNull().default(0),
  active: integer('active').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const handoutOperations = sqliteTable('handout_operations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  studentId: integer('student_id').notNull().references(() => students.id),
  handoutId: integer('handout_id').notNull().references(() => handouts.id),
  action: text('action', { enum: ['reserve', 'pay', 'deliver'] }).notNull(),
  paymentId: integer('payment_id').references(() => payments.id),
  status: text('status', { enum: ['reserved', 'paid', 'delivered'] }).notNull(),
  amountCents: integer('amount_cents').notNull().default(0),
  userId: integer('user_id').references(() => users.id),
  at: text('at').notNull(),
  cancelledAt: text('cancelled_at'),
  cancelledBy: integer('cancelled_by').references(() => users.id),
  cancelReason: text('cancel_reason'),
});

export const exams = sqliteTable('exams', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  gradeId: integer('grade_id').notNull().references(() => grades.id),
  groupId: integer('group_id').references(() => groups.id),
  maxDegree: real('max_degree').notNull(),
  passDegree: real('pass_degree'),
  date: text('date').notNull(),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
});

export const examScores = sqliteTable(
  'exam_scores',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    examId: integer('exam_id').notNull().references(() => exams.id),
    studentId: integer('student_id').notNull().references(() => students.id),
    degree: real('degree').notNull(),
    enteredBy: integer('entered_by').references(() => users.id),
    enteredAt: text('entered_at').notNull(),
    updatedAt: text('updated_at'),
  },
  (t) => [uniqueIndex('ux_exam_student').on(t.examId, t.studentId)],
);

export const expenseCategories = sqliteTable('expense_categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  icon: text('icon').notNull().default('other'),
  active: integer('active').notNull().default(1),
});

export const expenses = sqliteTable('expenses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  categoryId: integer('category_id').notNull().references(() => expenseCategories.id),
  amountCents: integer('amount_cents').notNull(),
  note: text('note'),
  date: text('date').notNull(),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  editedBy: integer('edited_by').references(() => users.id),
  editedAt: text('edited_at'),
  status: text('status', { enum: ['active', 'cancelled'] }).notNull().default('active'),
  cancelledAt: text('cancelled_at'),
  cancelledBy: integer('cancelled_by').references(() => users.id),
  cancelReason: text('cancel_reason'),
});

export const logs = sqliteTable('logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id'),
  detailsJson: text('details_json'),
  userId: integer('user_id').references(() => users.id),
  at: text('at').notNull(),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedBy: integer('updated_by').references(() => users.id),
  updatedAt: text('updated_at').notNull(),
});

export const analyticsStudents = sqliteTable('analytics_students', {
  studentId: integer('student_id').primaryKey().references(() => students.id),
  avgDegreePct: real('avg_degree_pct'),
  attendanceRate: real('attendance_rate'),
  score: real('score'),
  risk: text('risk'),
  riskReasons: text('risk_reasons'),
  commitmentRate: real('commitment_rate'),
  updatedAt: text('updated_at').notNull(),
});

export const analyticsGroups = sqliteTable('analytics_groups', {
  groupId: integer('group_id').primaryKey().references(() => groups.id),
  avgDegreePct: real('avg_degree_pct'),
  attendanceRate: real('attendance_rate'),
  score: real('score'),
  risk: text('risk'),
  riskReasons: text('risk_reasons'),
  studentsCount: integer('students_count'),
  stddev: real('stddev'),
  trend: text('trend'),
  updatedAt: text('updated_at').notNull(),
});

export const backupsLog = sqliteTable('backups_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  path: text('path').notNull(),
  size: integer('size').notNull(),
  at: text('at').notNull(),
  status: text('status').notNull(),
  integrityOk: integer('integrity_ok').notNull().default(0),
});

export const meta = sqliteTable('meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
