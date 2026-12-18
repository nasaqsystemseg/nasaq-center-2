import { z } from 'zod';
import type { IpcRegistry } from './registry';
import { hasPermission } from '../services/permissions';
import { listGrades, createGrade, updateGrade, gradePrice } from '../services/grades';
import {
  listStudents,
  getStudentDetail,
  createStudent,
  updateStudent,
  archiveStudent,
  restoreStudent,
  setStudentBillingStart,
  setStudentStatus,
  moveStudentsToGroup,
  findStudentByCode,
  getStudentRow,
  deleteStudent,
  groupRoster,
  resetStudentCodeSequence,
  renumberStudentCodes,
} from '../services/students';
import { listGroups, getGroup, createGroup, updateGroup, archiveGroup, generateSessionsForRange, ensureSessionsForDate } from '../services/groups';
import {
  listSessionsForDate,
  getSessionSummary,
  getSessionDetail,
  startSession,
  endSession,
  cancelSession,
  reopenSession,
  cancelSessionsForDate,
  createExtraSession,
  listSessionEdits,
  setSessionNotes,
} from '../services/sessions';
import {
  getSessionStudentCard,
  registerAttendance,
  updateAttendance,
  addAttendanceToFinished,
  cancelAttendance,
  undoLastRegistration,
  sessionCounters,
  listMakeupCandidates,
} from '../services/attendance';
import { dateOnly, idInput, monthKey, redactSessionDetail, redactStudentDetail, redactStudentItem, timeOnly, unknownOutput } from './shared';
import {
  analyzeStudentImport,
  buildImportTemplate,
  commitStudentImport,
  inspectStudentImport,
  IMPORT_FIELDS,
  type ImportField,
} from '../services/studentImport';
import { assertPhotoInput, isValidStoredPhoto, readStudentPhotoDataUrl, removeStudentPhoto, storePhotoFile } from '../services/studentPhotos';
import { normalizePhotoToPng } from '../services/photoImage';
import { groupMonthSheet } from '../services/groupSheet';
import fs from 'node:fs';
import path from 'node:path';

export function registerStudentHandlers(
  registry: IpcRegistry,
  /** Injected so integration tests can run without Electron's image decoder. */
  normalizePhoto: (buffer: Buffer) => Buffer | Promise<Buffer> = normalizePhotoToPng,
): void {
  registry.add('grades.list', {
    input: z.object({ includeInactive: z.boolean().optional() }).optional(),
    output: unknownOutput,
    permission: 'page.students',
    handler: (ctx, input) => {
      const rows = listGrades(ctx.db, input?.includeInactive ?? false);
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return rows.map((g) => ({
        ...g,
        subscriptionPriceCents: money ? g.subscriptionPriceCents : 0,
        sessionPriceCents: money ? g.sessionPriceCents : 0,
      }));
    },
  });

  registry.add('grades.create', {
    input: z.object({
      name: z.string().min(2).max(120),
      shortName: z.string().min(1).max(20),
      subscriptionPriceCents: z.number().int().min(0),
      sessionPriceCents: z.number().int().min(0),
      sort: z.number().int().min(0).optional(),
    }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) =>
      createGrade(ctx.db, ctx.user!, input, ctx.now(), ctx.settings.getString('collection.mode') as 'monthly' | 'per_session'),
  });

  registry.add('grades.update', {
    input: z.object({
      id: z.number().int().positive(),
      name: z.string().min(2).max(120).optional(),
      shortName: z.string().min(1).max(20).optional(),
      subscriptionPriceCents: z.number().int().min(0).optional(),
      sessionPriceCents: z.number().int().min(0).optional(),
      sort: z.number().int().min(0).optional(),
      active: z.boolean().optional(),
    }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      const { id, ...changes } = input;
      return updateGrade(ctx.db, ctx.user!, id, changes, ctx.now(), ctx.settings.getString('collection.mode') as 'monthly' | 'per_session');
    },
  });

  registry.add('grades.price', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.students',
    handler: (ctx, input) => {
      const price = gradePrice(ctx.db, input.id);
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return money ? price : { subscription: 0, session: 0 };
    },
  });

  registry.add('students.list', {
    input: z.object({
      q: z.string().max(120).optional(),
      gradeId: z.number().int().positive().nullable().optional(),
      groupId: z.number().int().positive().nullable().optional(),
      status: z.enum(['active', 'paused', 'archived', 'all']).optional(),
      payment: z.enum(['paid', 'due', 'late', 'exempt', 'not_due', 'all']).optional(),
      page: z.number().int().min(1).optional(),
      pageSize: z.number().int().min(1).max(200).optional(),
      sort: z.enum(['code', 'name', 'registered']).optional(),
      direction: z.enum(['asc', 'desc']).optional(),
      highAbsenceOnly: z.boolean().optional(),
      canSearchPhone: z.boolean().optional(),
    }).optional(),
    output: unknownOutput,
    permission: 'page.students',
    handler: (ctx, input) => {
      const grades = listGrades(ctx.db).map((g) => ({ id: g.id, shortName: g.shortName }));
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      const phone = hasPermission(ctx.db, ctx.user, 'phone_view');
      // QA-ADV SEC-09: the renderer's `canSearchPhone` flag is a hint, never a
      // permission — a payload cannot turn on phone search without `phone_view`.
      const result = listStudents(
        ctx.db,
        ctx.settings,
        { ...(input ?? {}), canSearchPhone: phone },
        ctx.now(),
        grades,
        { maskExempt: !money },
      );
      return {
        ...result,
        items: result.items.map((s) => redactStudentItem(s, money, phone)),
      };
    },
  });

  registry.add('students.get', {
    input: z.object({
      id: z.number().int().positive().optional(),
      code: z.number().int().positive().optional(),
      /** Codes repeat per grade, so a caller that knows the grade must say it. */
      gradeId: z.number().int().positive().optional(),
    }),
    output: unknownOutput,
    permission: 'page.students',
    handler: (ctx, input) => {
      let id = input.id;
      if (id == null && input.code != null) {
        const row = findStudentByCode(ctx.db, input.code, input.gradeId ?? null);
        if (!row) throw new Error('NOT_FOUND:student');
        id = row.id;
      }
      if (id == null) throw new Error('INVALID_INPUT');
      const detail = getStudentDetail(ctx.db, ctx.settings, id, ctx.now());
      return redactStudentDetail(detail, hasPermission(ctx.db, ctx.user, 'money_view'), hasPermission(ctx.db, ctx.user, 'phone_view'));
    },
  });

  registry.add('students.create', {
    input: z.object({
      name: z.string().min(2).max(120),
      phone: z.string().max(30).nullable().optional(),
      gradeId: z.number().int().positive(),
      groupId: z.number().int().positive().nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
      /** Stored name returned by students.photoStage, never a caller path. */
      photoFileName: z.string().max(80).nullable().optional(),
      registeredAt: z.string().max(30).optional(),
      overrideCapacity: z.boolean().optional(),
    }),
    output: unknownOutput,
    permission: 'students.create',
    write: true,
    handler: (ctx, input) => {
      const { overrideCapacity, photoFileName, ...data } = input;
      if (photoFileName != null && !isValidStoredPhoto(ctx.paths.userData, photoFileName)) throw new Error('INVALID_PHOTO');
      try {
        const result = createStudent(
          ctx.db,
          ctx.settings,
          ctx.user!,
          { ...data, photoPath: photoFileName ?? null },
          ctx.now(),
          overrideCapacity ?? false,
        );
        return {
          student: redactStudentDetail(result.student, hasPermission(ctx.db, ctx.user, 'money_view'), hasPermission(ctx.db, ctx.user, 'phone_view')),
          capacityWarning: result.capacityWarning,
        };
      } catch (error) {
        // Nothing was saved, so the freshly staged file must not stay behind.
        if (photoFileName) removeStudentPhoto(ctx.paths.userData, photoFileName);
        throw error;
      }
    },
  });

  registry.add('students.update', {
    input: z.object({
      id: z.number().int().positive(),
      name: z.string().min(2).max(120).optional(),
      phone: z.string().max(30).nullable().optional(),
      gradeId: z.number().int().positive().optional(),
      groupId: z.number().int().positive().nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
      /** Stored name returned by students.photoStage, never a caller path. */
      photoFileName: z.string().max(80).nullable().optional(),
      /** Removes the current photo and falls back to the initials avatar. */
      removePhoto: z.boolean().optional(),
      overrideCapacity: z.boolean().optional(),
    }),
    output: unknownOutput,
    permission: 'students.edit',
    write: true,
    handler: (ctx, input) => {
      const { id, overrideCapacity, photoFileName, removePhoto, ...changes } = input;
      if (photoFileName != null && !isValidStoredPhoto(ctx.paths.userData, photoFileName)) throw new Error('INVALID_PHOTO');
      const previous = getStudentRow(ctx.db, id)?.photo_path ?? null;
      const photoPath = removePhoto ? null : photoFileName ?? undefined;
      try {
        const detail = updateStudent(
          ctx.db,
          ctx.settings,
          ctx.user!,
          id,
          { ...changes, ...(photoPath === undefined ? {} : { photoPath }) },
          ctx.now(),
          overrideCapacity ?? false,
        );
        if (photoPath !== undefined && previous && previous !== photoPath) {
          removeStudentPhoto(ctx.paths.userData, previous);
        }
        return redactStudentDetail(detail, hasPermission(ctx.db, ctx.user, 'money_view'), hasPermission(ctx.db, ctx.user, 'phone_view'));
      } catch (error) {
        if (photoFileName) removeStudentPhoto(ctx.paths.userData, photoFileName);
        throw error;
      }
    },
  });

  registry.add('students.photo', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.students',
    readOnlyAllowed: true,
    handler: (ctx, input) => {
      const row = ctx.db.prepare('SELECT photo_path FROM students WHERE id=?').get(input.id) as
        | { photo_path: string | null }
        | undefined;
      if (!row) throw new Error('NOT_FOUND:student');
      return { dataUrl: readStudentPhotoDataUrl(ctx.paths.userData, row.photo_path) };
    },
  });

  registry.add('students.photoStage', {
    input: z.object({
      // ≤2 MB of PNG/JPEG/WebP, base64-encoded by the renderer picker or camera.
      data: z.string().min(4).max(4_000_000),
    }),
    output: unknownOutput,
    permission: 'page.students',
    write: true,
    // Decoding is async (Electron is imported lazily) and the handler writes a
    // file, not a row, so it owns its own execution.
    manualTransaction: true,
    handler: async (ctx, input) => {
      if (!hasPermission(ctx.db, ctx.user, 'students.create') && !hasPermission(ctx.db, ctx.user, 'students.edit')) {
        throw new Error('FORBIDDEN:students.photo');
      }
      const buffer = Buffer.from(input.data, 'base64');
      assertPhotoInput(buffer);
      return storePhotoFile(ctx.paths.userData, await normalizePhoto(buffer), ctx.now());
    },
  });

  registry.add('students.archive', {
    input: z.object({ id: z.number().int().positive(), reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'students.archive',
    write: true,
    handler: (ctx, input) => {
      archiveStudent(ctx.db, ctx.user!, input.id, input.reason, ctx.now());
      return { archived: true };
    },
  });

  // N-07: restoring an archived student is an admin action with a mandatory reason.
  registry.add('students.restore', {
    input: z.object({ id: z.number().int().positive(), reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'students.archive',
    write: true,
    handler: (ctx, input) => {
      restoreStudent(ctx.db, ctx.user!, input.id, input.reason, ctx.now());
      return { restored: true };
    },
  });

  // Owner report 5: the admin's permanent delete. Keeps the money rows (see
  // `deleteStudent`) and removes the student from every list and search.
  registry.add('students.delete', {
    input: z.object({
      id: z.number().int().positive(),
      reason: z.string().min(3).max(500),
      confirmCode: z.union([z.number().int(), z.string().max(20)]).optional(),
    }),
    output: unknownOutput,
    permission: 'students.delete',
    write: true,
    handler: (ctx, input) => {
      const photo = ctx.db.prepare('SELECT photo_path FROM students WHERE id=?').get(input.id) as
        | { photo_path: string | null }
        | undefined;
      const result = deleteStudent(ctx.db, ctx.user!, input.id, input, ctx.now());
      if (photo?.photo_path) removeStudentPhoto(ctx.paths.userData, photo.photo_path);
      return result;
    },
  });

  // Owner report 3: who is inside this group right now.
  registry.add('groups.roster', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.groups',
    readOnlyAllowed: true,
    handler: (ctx, input) => groupRoster(ctx.db, ctx.settings, input.id, ctx.now()),
  });

  // Owner request: one printable monthly attendance sheet per group.
  registry.add('groups.monthSheet', {
    input: z.object({ id: z.number().int().positive(), month: monthKey }),
    output: unknownOutput,
    permission: 'page.groups',
    readOnlyAllowed: true,
    handler: (ctx, input) => {
      const sheet = groupMonthSheet(ctx.db, input.id, input.month);
      if (hasPermission(ctx.db, ctx.user, 'phone_view')) return sheet;
      return { ...sheet, rows: sheet.rows.map((row) => ({ ...row, phone: null })) };
    },
  });

  // N-15: change «بداية الاشتراك» before the first payment (admin + reason).
  registry.add('students.setBillingStart', {
    input: z.object({
      id: z.number().int().positive(),
      startMonth: monthKey,
      ratioBp: z.number().int().min(0).max(10000).optional(),
      method: z.enum(['full', 'half', 'daily', 'sessions']).optional(),
      reason: z.string().min(3).max(500),
    }),
    output: unknownOutput,
    permission: 'custom_amount',
    write: true,
    handler: (ctx, input) => {
      setStudentBillingStart(ctx.db, ctx.user!, input.id, input, input.reason, ctx.now());
      return { ok: true };
    },
  });

  registry.add('students.setStatus', {
    input: z.object({
      id: z.number().int().positive(),
      status: z.enum(['active', 'paused']),
      reason: z.string().min(1).max(300),
    }),
    output: unknownOutput,
    permission: 'students.edit',
    write: true,
    handler: (ctx, input) => {
      setStudentStatus(ctx.db, ctx.user!, input.id, input.status, input.reason, ctx.now());
      return { ok: true };
    },
  });

  registry.add('students.moveGroup', {
    input: z.object({
      ids: z.array(z.number().int().positive()).min(1).max(500),
      groupId: z.number().int().positive(),
      overrideCapacity: z.boolean().optional(),
    }),
    output: unknownOutput,
    permission: 'students.edit',
    write: true,
    handler: (ctx, input) =>
      moveStudentsToGroup(ctx.db, ctx.user!, input.ids, input.groupId, ctx.now(), input.overrideCapacity ?? false),
  });

  // Owner report 4: apply the start number to future students, and (separately,
  // as an explicit admin action) move the existing students onto the pattern.
  registry.add('students.resetCodeSequence', {
    input: z.object({}).optional(),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx) => resetStudentCodeSequence(ctx.db, ctx.settings, ctx.user!, ctx.now()),
  });

  registry.add('students.renumberCodes', {
    input: z.object({}).optional(),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx) => renumberStudentCodes(ctx.db, ctx.settings, ctx.user!, ctx.now()),
  });

  registry.add('groups.list', {
    input: z.object({ includeArchived: z.boolean().optional() }).optional(),
    output: unknownOutput,
    permission: 'page.groups',
    handler: (ctx, input) => listGroups(ctx.db, input?.includeArchived ?? false),
  });

  registry.add('groups.get', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.groups',
    handler: (ctx, input) => {
      const group = getGroup(ctx.db, input.id);
      if (!group) throw new Error('NOT_FOUND:group');
      return group;
    },
  });

  registry.add('groups.create', {
    input: z.object({
      name: z.string().min(1).max(80),
      gradeId: z.number().int().positive(),
      days: z.array(z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])).min(1),
      startTime: timeOnly,
      endTime: timeOnly,
      capacity: z.number().int().min(1).max(500),
    }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => createGroup(ctx.db, ctx.settings, ctx.user!, input, ctx.now()),
  });

  registry.add('groups.update', {
    input: z.object({
      id: z.number().int().positive(),
      name: z.string().min(1).max(80).optional(),
      gradeId: z.number().int().positive().optional(),
      days: z.array(z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])).min(1).optional(),
      startTime: timeOnly.optional(),
      endTime: timeOnly.optional(),
      capacity: z.number().int().min(1).max(500).optional(),
    }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      const { id, ...changes } = input;
      return updateGroup(ctx.db, ctx.settings, ctx.user!, id, changes, ctx.now());
    },
  });

  registry.add('groups.archive', {
    input: idInput,
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      archiveGroup(ctx.db, ctx.user!, input.id, ctx.now());
      return { archived: true };
    },
  });

  registry.add('groups.generateSessions', {
    input: z.object({ from: dateOnly, to: dateOnly, allowPast: z.boolean().optional() }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => ({
      created: generateSessionsForRange(ctx.db, ctx.settings, input.from, input.to, {
        now: ctx.now(),
        allowPast: input.allowPast ?? false,
      }),
    }),
  });

  registry.add('sessions.list', {
    input: z.object({ date: dateOnly }),
    output: unknownOutput,
    permission: 'page.groups',
    handler: (ctx, input) => {
      // Keep today's sessions generated even if the app stays open past midnight.
      ensureSessionsForDate(ctx.db, ctx.settings, input.date, ctx.now());
      return listSessionsForDate(ctx.db, input.date);
    },
  });

  registry.add('sessions.summary', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.groups',
    handler: (ctx, input) => getSessionSummary(ctx.db, input.id),
  });

  registry.add('sessions.detail', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.attendance',
    handler: (ctx, input) => {
      const detail = getSessionDetail(ctx.db, ctx.settings, input.id, ctx.now());
      return redactSessionDetail(detail, hasPermission(ctx.db, ctx.user, 'money_view'), hasPermission(ctx.db, ctx.user, 'phone_view'));
    },
  });

  registry.add('sessions.start', {
    input: idInput,
    output: unknownOutput,
    permission: 'attendance.register',
    write: true,
    handler: (ctx, input) => startSession(ctx.db, ctx.user!, input.id, ctx.now()),
  });

  registry.add('sessions.end', {
    input: idInput,
    output: unknownOutput,
    permission: 'attendance.register',
    write: true,
    handler: (ctx, input) => endSession(ctx.db, ctx.user!, input.id, ctx.now()),
  });

  registry.add('sessions.cancel', {
    input: z.object({ id: z.number().int().positive(), reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => cancelSession(ctx.db, ctx.user!, input.id, input.reason, ctx.now()),
  });

  registry.add('sessions.reopen', {
    input: z.object({ id: z.number().int().positive(), reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => reopenSession(ctx.db, ctx.user!, input.id, input.reason, ctx.now()),
  });

  registry.add('sessions.cancelDay', {
    input: z.object({ date: dateOnly, reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => cancelSessionsForDate(ctx.db, ctx.user!, input.date, input.reason, ctx.now()),
  });

  registry.add('sessions.extra', {
    input: z.object({
      kind: z.enum(['extra_linked', 'extra_open']),
      groupId: z.number().int().positive().nullable().optional(),
      date: dateOnly.optional(),
      startTime: timeOnly.optional(),
      endTime: timeOnly.optional(),
    }),
    output: unknownOutput,
    permission: 'attendance.register',
    write: true,
    handler: (ctx, input) => createExtraSession(ctx.db, ctx.user!, input, ctx.now()),
  });

  registry.add('sessions.setNotes', {
    input: z.object({ id: z.number().int().positive(), notes: z.string().max(1000).nullable() }),
    output: unknownOutput,
    permission: 'attendance.register',
    write: true,
    handler: (ctx, input) => setSessionNotes(ctx.db, ctx.user!, input.id, input.notes, ctx.now()),
  });

  registry.add('sessions.edits', {
    input: z.object({ id: z.number().int().positive(), limit: z.number().int().min(1).max(200).optional() }),
    output: unknownOutput,
    permission: 'page.attendance',
    handler: (ctx, input) => listSessionEdits(ctx.db, input.id, input.limit),
  });

  registry.add('sessions.counters', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.attendance',
    handler: (ctx, input) => sessionCounters(ctx.db, input.id),
  });

  registry.add('attendance.card', {
    input: z.object({ sessionId: z.number().int().positive(), code: z.number().int().positive() }),
    output: unknownOutput,
    permission: 'attendance.register',
    handler: (ctx, input) => {
      const card = getSessionStudentCard(ctx.db, ctx.settings, input.sessionId, input.code, ctx.now());
      if (!card) return null;
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return {
        ...card,
        paymentState: money ? card.paymentState : card.paymentStateForSecretary,
        amountDueCents: money ? card.amountDueCents : 0,
      };
    },
  });

  registry.add('attendance.register', {
    input: z.object({
      sessionId: z.number().int().positive(),
      code: z.number().int().positive(),
      makeup: z.boolean().optional(),
      makesUpSessionId: z.number().int().positive().nullable().optional(),
      late: z.boolean().optional(),
      /** One-off admin override for attendance.blockLatePayment. */
      adminPassword: z.string().max(200).optional(),
    }),
    output: unknownOutput,
    permission: 'attendance.register',
    write: true,
    // Password verification is async, so the write cannot be wrapped by the
    // registry; registerAttendance opens its own transaction for insert + log.
    manualTransaction: true,
    handler: async (ctx, input) => {
      if (input.makeup && !hasPermission(ctx.db, ctx.user, 'attendance.makeup')) throw new Error('FORBIDDEN:attendance.makeup');
      const card = getSessionStudentCard(ctx.db, ctx.settings, input.sessionId, input.code, ctx.now());
      if (!card) throw new Error('INVALID_STUDENT');
      // `attendance.outsideGroupWarning` OFF registers outsiders as makeup
      // automatically; that still needs the makeup permission.
      if (
        !card.inSession &&
        ctx.settings.getBool('attendance.makeupEnabled') &&
        !ctx.settings.getBool('attendance.outsideGroupWarning') &&
        !hasPermission(ctx.db, ctx.user, 'attendance.makeup')
      ) {
        throw new Error('FORBIDDEN:attendance.makeup');
      }
      let overrideLatePayment = false;
      if (ctx.settings.getBool('attendance.blockLatePayment') && card.paymentState === 'late') {
        if (!input.adminPassword) throw new Error('LATE_PAYMENT_BLOCKED');
        if (!(await ctx.auth.verifyAnyAdminPassword(input.adminPassword))) throw new Error('INVALID_CREDENTIALS');
        overrideLatePayment = true;
      }
      const { adminPassword: _password, ...rest } = input;
      const result = registerAttendance(ctx.db, ctx.settings, ctx.user!, { ...rest, overrideLatePayment }, ctx.now());
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return {
        ...result,
        card: {
          ...result.card,
          paymentState: money ? result.card.paymentState : result.card.paymentStateForSecretary,
          amountDueCents: money ? result.card.amountDueCents : 0,
        },
      };
    },
  });

  registry.add('attendance.update', {
    input: z.object({
      id: z.number().int().positive(),
      status: z.enum(['present', 'absent', 'late']).optional(),
      type: z.enum(['regular', 'makeup']).optional(),
      reason: z.string().max(500).optional(),
    }),
    output: unknownOutput,
    permission: 'attendance.edit_after_end',
    write: true,
    handler: (ctx, input) => {
      const { id, ...changes } = input;
      updateAttendance(ctx.db, ctx.settings, ctx.user!, id, changes, ctx.now());
      return { updated: true };
    },
  });

  registry.add('attendance.makeupOptions', {
    input: z.object({ studentId: z.number().int().positive() }),
    output: unknownOutput,
    permission: 'page.attendance',
    handler: (ctx, input) => listMakeupCandidates(ctx.db, input.studentId),
  });

  registry.add('attendance.add', {
    input: z.object({
      sessionId: z.number().int().positive(),
      code: z.number().int().positive(),
      status: z.enum(['present', 'absent', 'late']).optional(),
      type: z.enum(['regular', 'makeup']).optional(),
      reason: z.string().max(500).optional(),
    }),
    output: unknownOutput,
    permission: 'attendance.edit_after_end',
    write: true,
    handler: (ctx, input) => ({ id: addAttendanceToFinished(ctx.db, ctx.settings, ctx.user!, input, ctx.now()) }),
  });

  registry.add('attendance.cancel', {
    input: z.object({ id: z.number().int().positive(), reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'attendance.edit_after_end',
    write: true,
    handler: (ctx, input) => cancelAttendance(ctx.db, ctx.user!, input.id, input.reason, ctx.now()),
  });

  registry.add('attendance.undo', {
    input: z.object({ sessionId: z.number().int().positive() }),
    output: unknownOutput,
    permission: 'attendance.register',
    write: true,
    handler: (ctx, input) => ({ id: undoLastRegistration(ctx.db, ctx.user!, input.sessionId, ctx.now()) }),
  });

  const importMapping = z.object({
    name: z.string().max(120).optional(),
    phone: z.string().max(120).optional(),
    grade: z.string().max(120).optional(),
    group: z.string().max(120).optional(),
    notes: z.string().max(120).optional(),
    registeredAt: z.string().max(120).optional(),
  });
  const importPayload = z.object({
    fileName: z.string().min(1).max(200),
    // ~10 MB of workbook bytes, base64-encoded by the renderer picker.
    data: z.string().min(4).max(14_000_000),
    mapping: importMapping.optional(),
  });

  registry.add('students.importInspect', {
    input: importPayload,
    output: unknownOutput,
    permission: 'students.create',
    handler: (ctx, input) =>
      inspectStudentImport({
        fileName: input.fileName,
        data: input.data,
        mapping: (input.mapping ?? {}) as Partial<Record<ImportField, string>>,
      }),
  });

  registry.add('students.importPreview', {
    input: importPayload,
    output: unknownOutput,
    permission: 'students.create',
    handler: (ctx, input) =>
      analyzeStudentImport(
        ctx.db,
        { fileName: input.fileName, data: input.data, mapping: (input.mapping ?? {}) as Partial<Record<ImportField, string>> },
        { canSeePhone: hasPermission(ctx.db, ctx.user, 'phone_view'), now: ctx.now() },
      ),
  });

  registry.add('students.importCommit', {
    input: importPayload,
    output: unknownOutput,
    permission: 'students.create',
    write: true,
    // The handler parses the workbook before writing, so it owns its transaction.
    manualTransaction: true,
    handler: (ctx, input) =>
      commitStudentImport(
        ctx.db,
        ctx.settings,
        ctx.user!,
        { fileName: input.fileName, data: input.data, mapping: (input.mapping ?? {}) as Partial<Record<ImportField, string>> },
        ctx.now(),
      ),
  });

  registry.add('students.importTemplate', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'students.create',
    readOnlyAllowed: true,
    handler: async (ctx) => {
      fs.mkdirSync(ctx.paths.exportsDir, { recursive: true });
      const target = path.join(ctx.paths.exportsDir, 'قالب-استيراد-الطلاب.xlsx');
      await buildImportTemplate().xlsx.writeFile(target);
      return { path: target, columns: IMPORT_FIELDS };
    },
  });

  registry.add('attendance.counters', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.attendance',
    handler: (ctx, input) => sessionCounters(ctx.db, input.id),
  });
}
