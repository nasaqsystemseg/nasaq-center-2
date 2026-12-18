import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Banner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { invoke } from '@/services/api';
import { errorText, initials } from '@/lib/format';
import { useAppStore } from '@/store/app';
import type { Grade, Group, StudentDetail } from '@shared/types';
import { useQuery } from '@/services/api';

const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const PHOTO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function cameraErrorText(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'لم يُسمح باستخدام الكاميرا. اختر صورة من الملفات، أو اسمح بالكاميرا من نافذة الإذن ثم أعد المحاولة.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'لم يتم العثور على كاميرا متصلة بهذا الجهاز.';
  if (name === 'NotReadableError') return 'الكاميرا مستخدمة من برنامج آخر. أغلق البرنامج ثم أعد المحاولة.';
  return 'تعذر تشغيل الكاميرا. يمكنك اختيار صورة من الملفات بدلًا منها.';
}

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

  // Photo state: `photoFileName` is a stored name generated in main, never a path.
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFileName, setPhotoFileName] = useState<string | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const { data: grades } = useQuery<Grade[]>('grades.list', undefined, [open]);
  const { data: groups } = useQuery<Group[]>('groups.list', undefined, [open]);
  const codeStart = Number(useAppStore((s) => s.bootstrap?.settings['students.codeStart']) ?? 1001);

  useEffect(() => {
    if (!open) return;
    setName(student?.name ?? '');
    setPhone(student?.phone ?? '');
    setGradeId(String(student?.gradeId ?? defaultGradeId ?? ''));
    setGroupId(student?.groupId ? String(student.groupId) : '');
    setNotes(student?.notes ?? '');
    setError(null);
    setCapacityWarning(null);
    setPhotoFileName(null);
    setPhotoRemoved(false);
    setPhotoError(null);
    setCameraOpen(false);
  }, [open, student, defaultGradeId]);

  // Show the saved photo when editing; the renderer receives a data URL, not a path.
  useEffect(() => {
    if (!open || !student?.photoPath) {
      setPhotoPreview(null);
      return;
    }
    let cancelled = false;
    void invoke<{ dataUrl: string | null }>('students.photo', { id: student.id })
      .then((result) => {
        if (!cancelled) setPhotoPreview(result?.dataUrl ?? null);
      })
      .catch(() => {
        if (!cancelled) setPhotoPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, student?.id, student?.photoPath]);

  // Camera lifecycle: released whenever the dialog closes or the form unmounts.
  useEffect(() => {
    if (!cameraOpen) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    setCameraError(null);
    setCameraReady(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('الكاميرا غير متاحة في هذا الجهاز. اختر صورة من الملفات.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 640 } }, audio: false })
      .then((next) => {
        if (cancelled) {
          next.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = next;
        if (videoRef.current) {
          videoRef.current.srcObject = next;
          void videoRef.current.play().catch(() => undefined);
        }
        setCameraReady(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) setCameraError(cameraErrorText(err));
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      setCameraReady(false);
    };
  }, [cameraOpen]);

  const stagePhoto = async (base64: string) => {
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const stored = await invoke<{ fileName: string; dataUrl: string }>('students.photoStage', { data: base64 });
      setPhotoFileName(stored.fileName);
      setPhotoPreview(stored.dataUrl);
      setPhotoRemoved(false);
    } catch (err) {
      setPhotoError(errorText(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  const onPickFile = (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.has(file.type)) return setPhotoError('اختر صورة PNG أو JPG أو WebP فقط');
    if (file.size > PHOTO_MAX_BYTES) return setPhotoError('حجم الصورة أكبر من 2 ميجابايت');
    setPhotoBusy(true);
    setPhotoError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.slice(result.indexOf(',') + 1);
      void stagePhoto(base64);
    };
    reader.onerror = () => {
      setPhotoBusy(false);
      setPhotoError('تعذر قراءة ملف الصورة');
    };
    reader.readAsDataURL(file);
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video || !cameraReady || video.videoWidth === 0) return;
    const scale = Math.min(1, 512 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return setCameraError('تعذر تجهيز الصورة من الكاميرا');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    setCameraOpen(false);
    void stagePhoto(dataUrl.slice(dataUrl.indexOf(',') + 1));
  };

  const removePhoto = () => {
    setPhotoFileName(null);
    setPhotoPreview(null);
    setPhotoRemoved(true);
    setPhotoError(null);
  };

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
        ...(photoFileName ? { photoFileName } : {}),
        ...(photoRemoved ? { removePhoto: true } : {}),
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
    <>
      <Popup
        open={open && !cameraOpen}
        onClose={onClose}
        title={student ? 'تعديل بيانات الطالب' : 'إضافة طالب جديد'}
        confirmLabel={student ? 'حفظ التعديلات' : 'إضافة الطالب'}
        onConfirm={() => void submit()}
        loading={loading}
        width={560}
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-[10px] border border-line bg-surface p-3">
            {photoPreview ? (
              <img
                src={photoPreview}
                alt={name || 'صورة الطالب'}
                data-testid="student-photo-preview"
                className="h-16 w-16 shrink-0 rounded-full border border-line object-cover"
              />
            ) : (
              <span
                data-testid="student-photo-preview-initials"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-neutral-bg text-lg font-bold text-ink-muted"
              >
                {initials(name || 'طالب')}
              </span>
            )}
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[9px] border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink-body hover:border-primary-600/40 hover:text-primary-700">
                <ImagePlus size={14} />
                اختيار صورة
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  data-testid="student-photo-input"
                  disabled={photoBusy}
                  onChange={(e) => {
                    onPickFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <Button
                size="sm"
                variant="secondary"
                icon={<Camera size={14} />}
                disabled={photoBusy}
                onClick={() => setCameraOpen(true)}
              >
                التقاط من الكاميرا
              </Button>
              {photoPreview && (
                <Button size="sm" variant="secondary" icon={<Trash2 size={14} />} disabled={photoBusy} onClick={removePhoto}>
                  إزالة الصورة
                </Button>
              )}
              {photoBusy && <span className="text-[10px] text-ink-muted">جارٍ تجهيز الصورة...</span>}
            </div>
            <div className="basis-full text-[10px] leading-4 text-ink-faint">
              صورة اختيارية حتى 2 ميجابايت، تُصغَّر إلى 512 بكسل وتُحفظ في مجلد بيانات البرنامج. بدون صورة تظهر الأحرف الأولى من الاسم.
            </div>
          </div>
          {photoError && <Banner tone="danger">{photoError}</Banner>}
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
            <div className="text-[10px] leading-4 text-ink-faint">
              سيتم توليد كود الطالب تلقائيًا من رقم بداية صفه ({Number.isFinite(codeStart) && codeStart > 0 ? codeStart : 1001})، لأن كل صف يُرقّم طلابه بنفسه. إذا حُذف طالب نهائيًا يعود كوده متاحًا لأول طالب جديد في نفس الصف.
            </div>
          )}
        </div>
      </Popup>

      <Popup
        open={open && cameraOpen}
        onClose={() => setCameraOpen(false)}
        title="التقاط صورة الطالب"
        confirmLabel="التقاط الصورة"
        onConfirm={capture}
        confirmDisabled={!cameraReady}
        width={480}
      >
        <div className="flex flex-col gap-2">
          <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-[10px] border border-line bg-black">
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
          </div>
          {cameraError && <Banner tone="danger">{cameraError}</Banner>}
          {!cameraReady && !cameraError && <div className="text-center text-[11px] text-ink-muted">جارٍ تشغيل الكاميرا...</div>}
        </div>
      </Popup>
    </>
  );
}
