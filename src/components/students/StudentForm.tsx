import { useEffect, useMemo, useState } from 'react';
import { Popup } from '@/components/ui/popup';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Banner } from '@/components/ui/feedback';
import { invoke } from '@/services/api';
import { errorText } from '@/lib/format';
import type { Grade, Group, StudentDetail } from '@shared/types';
import { useQuery } from '@/services/api';

export function StudentForm({
  open,
  onClose,
  student,
  defaultGradeId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  student?: StudentDetail | null;
  defaultGradeId?: number | null;
  onSaved: (student: StudentDetail) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gradeId, setGradeId] = useState<string>('');
  const [groupId, setGroupId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [capacityWarning, setCapacityWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { data: grades } = useQuery<Grade[]>('grades.list', undefined, [open]);
  const { data: groups } = useQuery<Group[]>('groups.list', undefined, [open]);

  useEffect(() => {
    if (!open) return;
    setName(student?.name ?? '');
    setPhone(student?.phone ?? '');
    setGradeId(String(student?.gradeId ?? defaultGradeId ?? ''));
    setGroupId(student?.groupId ? String(student.groupId) : '');
    setNotes(student?.notes ?? '');
    setError(null);
    setCapacityWarning(null);
  }, [open, student, defaultGradeId]);

  const groupOptions = useMemo(
    () =>
      (groups ?? [])
        .filter((g) => g.status === 'active' && (!gradeId || g.gradeId === Number(gradeId)))
        .map((g) => ({ value: g.id, label: `${g.name} — ${g.studentsCount}/${g.capacity}` })),
    [groups, gradeId],
  );

  const submit = async () => {
    setError(null);
    setCapacityWarning(null);
    if (name.trim().length < 2) return setError('اكتب اسم الطالب بشكل صحيح');
    if (!gradeId) return setError('اختر الصف الدراسي');
    setLoading(true);
    try {
      const payload = {
        name: name.trim(),
        phone: phone.trim() || null,
        gradeId: Number(gradeId),
        groupId: groupId ? Number(groupId) : null,
        notes: notes.trim() || null,
      };
      if (student) {
        const detail = (await invoke<StudentDetail>('students.update', { id: student.id, ...payload })) as StudentDetail;
        onSaved(detail);
      } else {
        const result = (await invoke<{ student: StudentDetail; capacityWarning: string | null }>('students.create', payload)) as {
          student: StudentDetail;
          capacityWarning: string | null;
        };
        if (result.capacityWarning) {
          setCapacityWarning(result.capacityWarning);
          onSaved(result.student);
          return;
        }
        onSaved(result.student);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={student ? 'تعديل بيانات الطالب' : 'إضافة طالب جديد'}
      confirmLabel={student ? 'حفظ التعديلات' : 'إضافة الطالب'}
      onConfirm={() => void submit()}
      loading={loading}
      width={560}
    >
      <div className="flex flex-col gap-3">
        <Input label="اسم الطالب" value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الكامل" autoFocus />
        <div className="grid grid-cols-2 gap-3">
          <Input label="رقم الموبايل" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" dir="ltr" className="text-left" />
          <Select
            label="الصف الدراسي"
            value={gradeId}
            onChange={(e) => {
              setGradeId(e.target.value);
              setGroupId('');
            }}
            options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))}
            placeholder="اختر الصف"
          />
        </div>
        <Select label="المجموعة" value={groupId} onChange={(e) => setGroupId(e.target.value)} options={groupOptions} placeholder="بدون مجموعة" />
        <Textarea label="ملاحظات" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="أي ملاحظات تخص الطالب (اختياري)" />
        {capacityWarning && <Banner tone="warning">{capacityWarning}</Banner>}
        {error && <Banner tone="danger">{error}</Banner>}
        {!student && (
          <div className="text-[10px] leading-4 text-ink-faint">سيتم توليد كود الطالب تلقائيًا ويبدأ من 1001 ولا يُعاد استخدامه.</div>
        )}
      </div>
    </Popup>
  );
}
