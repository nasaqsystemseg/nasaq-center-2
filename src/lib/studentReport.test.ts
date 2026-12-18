import { describe, expect, it } from 'vitest';
import type { StudentDetail } from '@shared/types';
import { buildStudentReportHtml } from './studentReport';

function detail(overrides: Partial<StudentDetail> = {}): StudentDetail {
  return {
    id: 1,
    code: 1001,
    name: 'أحمد <محمد>',
    phone: '01000000000',
    gradeId: 1,
    gradeName: 'الصف الأول',
    gradeShortName: '1',
    groupId: 1,
    groupName: 'مجموعة 1',
    status: 'active',
    registeredAt: '2026-01-05',
    notes: null,
    photoPath: null,
    payment: {
      state: 'paid',
      stateForSecretary: 'paid',
      amountDueCents: 0,
      exemptionPercent: 0,
    },
    highAbsence: false,
    absenceCount30: 0,
    archivedAt: null,
    assignmentFrom: '2026-01-01',
    attendance: [
      { id: 1, sessionId: 1, date: '2026-01-20', groupName: 'مجموعة 1', status: 'present', type: 'regular', recordedAt: '2026-01-20T10:00:00', sessionNote: null },
      { id: 2, sessionId: 2, date: '2026-02-03', groupName: 'مجموعة 1', status: 'absent', type: 'regular', recordedAt: '2026-02-03T10:00:00', sessionNote: null },
    ],
    attendanceRate: 50,
    attendedCount: 1,
    absentCount: 1,
    makeupCount: 0,
    payments: [
      { id: 1, receiptNo: 1, kind: 'subscription', periodMonth: '2026-01', amountCents: 50000, status: 'active', createdAt: '2026-01-06T09:00:00', note: null, handoutName: null },
      { id: 2, receiptNo: 2, kind: 'handout', periodMonth: null, amountCents: 2500, status: 'active', createdAt: '2026-02-02T09:00:00', note: null, handoutName: 'ملزمة' },
    ],
    handoutOperations: [],
    exams: [
      { id: 1, name: 'امتحان يناير', kind: 'exam', date: '2026-01-20', degree: 8, maxDegree: 10, percent: 80 },
      { id: 2, name: 'متابعة فبراير', kind: 'daily', date: '2026-02-02', degree: 5, maxDegree: 10, percent: 50 },
    ],
    monthlyAttendance: [{ month: '2026-01', rate: 100 }],
    ...overrides,
  };
}

describe('student report HTML', () => {
  it('includes only the chosen month and escapes the student name', () => {
    const html = buildStudentReportHtml(detail(), '2026-01', { centerName: 'سنتر الاختبار' });
    expect(html).toContain('أحمد &lt;محمد&gt;');
    expect(html).not.toContain('أحمد <محمد>');
    expect(html).toContain('امتحان يناير');
    expect(html).not.toContain('متابعة فبراير');
    expect(html).toContain('500.00');
    expect(html).not.toContain('25.00');
    expect(html).toContain('يناير 2026');
  });

  it('states an empty month instead of showing zeros as data', () => {
    const html = buildStudentReportHtml(detail(), '2026-05', { centerName: 'سنتر الاختبار' });
    expect(html).toContain('لا توجد حركات مالية في هذا الشهر');
    expect(html).toContain('لا توجد سجلات حضور في هذا الشهر');
    expect(html).toContain('لا توجد درجات في هذا الشهر');
  });
});
