import { useEffect, useMemo, useState } from 'react';
import { Popup } from '@/components/ui/popup';
import { Input, Select } from '@/components/ui/input';
import { TimeField } from '@/components/ui/time-field';
import { Banner } from '@/components/ui/feedback';
import { invoke, useQuery } from '@/services/api';
import { useAppStore } from '@/store/app';
import { errorText } from '@/lib/format';
import { findScheduleConflict } from '@shared/domain/groups';
import type { Grade, Group } from '@shared/types';

const DAYS: { key: string; label: string }[] = [
  { key: 'sat', label: 'السبت' },
  { key: 'sun', label: 'الأحد' },
  { key: 'mon', label: 'الاثنين' },
  { key: 'tue', label: 'الثلاثاء' },
  { key: 'wed', label: 'الأربعاء' },
  { key: 'thu', label: 'الخميس' },
  { key: 'fri', label: 'الجمعة' },
];

export function GroupForm({
  open,
  onClose,
  group,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  group?: Group | null;
  onSaved: (group: Group) => void;
}) {
  const [name, setName] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [days, setDays] = useState<string[]>([]);
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('16:00');
  const [capacity, setCapacity] = useState('30');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { data: grades } = useQuery<Grade[]>('grades.list', undefined, [open]);
  const { data: groups } = useQuery<Group[]>('groups.list', undefined, [open]);
  const preventConflict = useAppStore((s) => s.bootstrap?.settings['groups.preventTimeConflict'] !== false);

  useEffect(() => {
    if (!open) return;
    setName(group?.name ?? '');
    setGradeId(group?.gradeId ? String(group.gradeId) : '');
    setDays(group?.days ?? []);
    setStartTime(group?.startTime ?? '14:00');
    setEndTime(group?.endTime ?? '16:00');
    setCapacity(String(group?.capacity ?? 30));
    setError(null);
  }, [open, group]);

  const gradeOptions = useMemo(() => (grades ?? []).map((g) => ({ value: g.id, label: g.name })), [grades]);

  const toggleDay = (day: string) => {
    setDays((current) => (current.includes(day) ? current.filter((d) => d !== day) : [...current, day]));
  };

  const save = async () => {
    setError(null);
    if (name.trim().length < 1) return setError('اكتب اسم المجموعة');
    if (!gradeId) return setError('اختر الصف');
    if (days.length === 0) return setError('اختر يومًا واحدًا على الأقل');
    if (endTime <= startTime) return setError('وقت النهاية يجب أن يكون بعد وقت البداية');
    const capacityNumber = Number(capacity);
    if (!Number.isInteger(capacityNumber) || capacityNumber < 1) return setError('السعة يجب أن تكون رقمًا أكبر من صفر');
    if (preventConflict) {
      const conflict = findScheduleConflict(groups ?? [], { days, startTime, endTime }, group?.id);
      if (conflict) return setError(`يوجد تعارض مع مجموعة «${conflict.name}» في نفس اليوم والوقت`);
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        gradeId: Number(gradeId),
        days,
        startTime,
        endTime,
        capacity: capacityNumber,
      };
      const saved = group
        ? await invoke<Group>('groups.update', { id: group.id, ...payload })
        : await invoke<Group>('groups.create', payload);
      onSaved(saved);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={group ? 'تعديل المجموعة' : 'مجموعة جديدة'}
      confirmLabel={group ? 'حفظ التعديلات' : 'إنشاء المجموعة'}
      confirmTestId="group-save"
      onConfirm={() => void save()}
      loading={saving}
      width={480}
    >
      <div className="flex flex-col gap-3">
        <Input data-testid="group-name" label="اسم المجموعة" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: مجموعة الأحد" autoFocus />
        <Select data-testid="group-grade" label="الصف" value={gradeId} onChange={(e) => setGradeId(e.target.value)} options={gradeOptions} placeholder="اختر الصف" />
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-ink-body">أيام المجموعة</span>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((day) => {
              const active = days.includes(day.key);
              return (
                <button
                  key={day.key}
                  type="button"
                  data-testid={`group-day-${day.key}`}
                  aria-pressed={active}
                  onClick={() => toggleDay(day.key)}
                  className={`h-7 rounded-chip border px-3 text-xs font-semibold transition-colors ${
                    active ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line bg-surface text-ink-body hover:bg-neutral-bg'
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TimeField data-testid="group-start" label="وقت البداية" value={startTime} onChange={setStartTime} />
          <TimeField data-testid="group-end" label="وقت النهاية" value={endTime} onChange={setEndTime} />
        </div>
        <Input
          data-testid="group-capacity"
          label="السعة"
          type="number"
          min={1}
          max={500}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          className="num"
          hint="أقصى عدد طلاب في المجموعة"
        />
        {error && <Banner tone="danger">{error}</Banner>}
        <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
          تعديل الأيام أو الأوقات يعيد جدولة الحصص القادمة فقط. الحصص التي بدأت أو سُجّل فيها حضور لا تتغير.
        </div>
      </div>
    </Popup>
  );
}
