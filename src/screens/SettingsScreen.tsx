import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookMarked,
  CalendarCheck,
  ClipboardList,
  Database,
  GraduationCap,
  LayoutDashboard,
  Lock,
  Palette,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input, Select } from '@/components/ui/input';
import { TimeField } from '@/components/ui/time-field';
import { Checkbox, Switch } from '@/components/ui/toggle';
import { Popup } from '@/components/ui/popup';
import { SidePanel } from '@/components/ui/side-panel';
import { Banner, EmptyState, Skeleton } from '@/components/ui/feedback';
import {
  SettingsChangeLogPopup,
  SettingsImportDialog,
  describeChange,
  settingActionLabel,
  type ChangeLogRow,
} from '@/components/settings/SettingsTransfer';
import { ApiError, invoke, useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatDateTime, formatMoney, parseMoneyToCents, today, addDays } from '@/lib/format';
import { askSensitive, settingBool } from '@/lib/settings';
import { ADMIN_ONLY_KEYS, PERMISSION_LABELS, SECRETARY_DEFAULTS, type PermissionKey } from '@shared/permissions';
import type { Grade, Group } from '@shared/types';

interface UserRow {
  id: number;
  username: string;
  displayName: string;
  role: 'admin' | 'secretary';
  status: 'active' | 'disabled';
  lastLoginAt: string | null;
  pinLength: number | null;
  permissions: PermissionKey[];
}

interface MatrixRow {
  key: PermissionKey;
  allowed: boolean;
  adminOnly: boolean;
}

interface BackupEntry {
  id: number | null;
  fileName: string;
  path: string;
  size: number;
  at: string;
  status: string;
  integrityOk: boolean;
}

interface BackupInfo {
  dir: string;
  sameDrive: boolean;
  warning: string | null;
  retention: number;
  dailyEnabled: boolean;
  dailyTime: string;
  lastRunAt: string;
  lastStatus: string;
}

interface BackupPreview {
  valid: boolean;
  path: string;
  fileName: string;
  size: number;
  at: string;
  integrityOk: boolean;
  schemaVersion: number | null;
  counts: { students: number; sessions: number; payments: number; expenses: number; attendances: number };
  recoveryAvailable: boolean;
  usedRecoveryKey: boolean;
  error?: 'INVALID_BACKUP' | 'WRONG_KEY' | 'NO_RECOVERY_FILE';
}

interface GradeFormState {
  id: number | null;
  name: string;
  shortName: string;
  subscription: string;
  session: string;
  sort: string;
}

type Draft = Record<string, unknown>;

const TABS = [
  { key: 'general', label: 'عام', icon: <Settings2 size={15} /> },
  { key: 'accounts', label: 'الحسابات والصلاحيات', icon: <UserCog size={15} /> },
  { key: 'students', label: 'الطلاب والكود', icon: <Users size={15} /> },
  { key: 'attendance', label: 'الحضور', icon: <CalendarCheck size={15} /> },
  { key: 'collection', label: 'التحصيل والإعفاء', icon: <Wallet size={15} /> },
  { key: 'groups', label: 'المجموعات', icon: <GraduationCap size={15} /> },
  { key: 'handouts', label: 'المذكرات', icon: <BookMarked size={15} /> },
  { key: 'exams', label: 'الامتحانات', icon: <ClipboardList size={15} /> },
  { key: 'analytics', label: 'الأداء والتنبيهات', icon: <LayoutDashboard size={15} /> },
  { key: 'archive', label: 'الأرشيف', icon: <Archive size={15} /> },
  { key: 'backup', label: 'النسخ الاحتياطي', icon: <Database size={15} /> },
  { key: 'security', label: 'الأمان والترخيص', icon: <ShieldCheck size={15} /> },
  { key: 'ui', label: 'الواجهة', icon: <Palette size={15} /> },
];

const DAYS: { key: string; label: string }[] = [
  { key: 'sun', label: 'الأحد' },
  { key: 'mon', label: 'الإثنين' },
  { key: 'tue', label: 'الثلاثاء' },
  { key: 'wed', label: 'الأربعاء' },
  { key: 'thu', label: 'الخميس' },
  { key: 'fri', label: 'الجمعة' },
  { key: 'sat', label: 'السبت' },
];

const PAGE_KEYS = Object.keys(PERMISSION_LABELS).filter((key) => key.startsWith('page.')) as PermissionKey[];
const ACTION_KEYS = Object.keys(PERMISSION_LABELS).filter((key) => !key.startsWith('page.')) as PermissionKey[];

function str(value: unknown, fallback = ''): string {
  return value == null ? fallback : String(value);
}
function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function bool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function SettingsScreen() {
  const toast = useAppStore((s) => s.toast);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const setBootstrap = useAppStore((s) => s.setBootstrap);
  const navigate = useAppStore((s) => s.navigate);
  const canManage = usePerm('settings.manage');
  const canUsers = usePerm('users.manage');
  const canBackup = usePerm('backup.manage');

  const [tab, setTab] = useState('general');
  const [draft, setDraft] = useState<Draft>({});
  const [baseline, setBaseline] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetDataOpen, setResetDataOpen] = useState(false);
  const [resetDataPassword, setResetDataPassword] = useState('');
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupPreview | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreRecoveryKey, setRestoreRecoveryKey] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [userPanel, setUserPanel] = useState<'create' | 'edit' | null>(null);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [matrix, setMatrix] = useState<MatrixRow[]>([]);
  const [userForm, setUserForm] = useState({ username: '', displayName: '', role: 'secretary' as 'admin' | 'secretary', password: '', pin: '', pinLength: 4 });
  const [userError, setUserError] = useState<string | null>(null);
  const [pinTarget, setPinTarget] = useState<UserRow | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [passwordTarget, setPasswordTarget] = useState<UserRow | null>(null);
  const [passwordValue, setPasswordValue] = useState('');
  const [specialOpen, setSpecialOpen] = useState(false);
  const [specialGroupId, setSpecialGroupId] = useState('');
  const [specialDate, setSpecialDate] = useState(today());
  const [specialStart, setSpecialStart] = useState('');
  const [specialEnd, setSpecialEnd] = useState('');
  const [cancelDayOpen, setCancelDayOpen] = useState(false);
  const [cancelDate, setCancelDate] = useState(today());
  const [cancelReason, setCancelReason] = useState('');
  const [groupsBusy, setGroupsBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [changeLogOpen, setChangeLogOpen] = useState(false);
  const [gradeForm, setGradeForm] = useState<GradeFormState | null>(null);
  const [gradeBusy, setGradeBusy] = useState(false);
  // Deposit money is stored in piasters; the field keeps the raw text so typing "12." is not reverted.
  const [depositFixed, setDepositFixed] = useState('');
  // Owner report 4: apply the code start to future students, and optionally
  // renumber the current ones, as two separate confirmed actions.
  const [codeAction, setCodeAction] = useState<'reset' | 'renumber' | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);

  const { data: settings, loading } = useQuery<Draft>('settings.get');
  const { data: users, reload: reloadUsers } = useQuery<UserRow[]>('users.list', undefined, [], canUsers);
  const { data: backups, reload: reloadBackups } = useQuery<BackupEntry[]>('backup.list', undefined, [], canBackup);
  const { data: backupInfo, reload: reloadBackupInfo } = useQuery<BackupInfo>('backup.info', undefined, [], canBackup);
  // «تطبيق التغييرات»: the latest settings write, whoever made it and when.
  const { data: lastChanges, reload: reloadLastChanges } = useQuery<ChangeLogRow[]>(
    'logs.list',
    { limit: 1, entity: 'settings' },
    [],
    canManage,
  );
  const lastChange = lastChanges?.[0] ?? null;
  const { data: groups } = useQuery<Group[]>('groups.list', undefined, [], tab === 'groups');
  const canMoney = usePerm('money_view');
  const logoDataUrl = bootstrap?.logoDataUrl ?? null;
  const { data: grades, reload: reloadGrades } = useQuery<Grade[]>(
    'grades.list',
    { includeInactive: true },
    [],
    tab === 'collection' && canManage,
  );

  useEffect(() => {
    if (settings && Object.keys(baseline).length === 0) {
      setDraft(settings);
      setBaseline(settings);
    }
    if (settings) setDepositFixed(String(num(settings['handouts.depositFixedCents'], 5000) / 100));
  }, [settings, baseline]);

  const set = (key: string, value: unknown) => setDraft((d) => ({ ...d, [key]: value }));
  const changedKeys = useMemo(
    () => Object.keys(draft).filter((key) => JSON.stringify(draft[key]) !== JSON.stringify(baseline[key])),
    [draft, baseline],
  );

  const save = async () => {
    if (changedKeys.length === 0) {
      toast('info', 'لا توجد تغييرات لحفظها');
      return;
    }
    setSaving(true);
    try {
      const values: Draft = {};
      for (const key of changedKeys) values[key] = draft[key];
      await invoke('settings.update', { values });
      const nextSettings = { ...(bootstrap?.settings ?? {}), ...values };
      if (bootstrap) setBootstrap({ ...bootstrap, settings: nextSettings });
      setBaseline(draft);
      toast('success', `تم حفظ ${changedKeys.length} إعداد`);
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    setDraft(baseline);
    setDepositFixed(String(num(baseline['handouts.depositFixedCents'], 5000) / 100));
    toast('info', 'تم إلغاء التغييرات غير المحفوظة');
  };

  const applyCodeSequence = async () => {
    setCodeBusy(true);
    try {
      const result = await invoke<{ start: number; nextCode: number }>('students.resetCodeSequence');
      toast('success', `ابدأ كود الطلاب الجدد من ${result.start} — أول كود متاح ${result.nextCode}`);
      setCodeAction(null);
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setCodeBusy(false);
    }
  };

  const renumberCodes = async () => {
    setCodeBusy(true);
    try {
      const result = await invoke<{ renumbered: number; firstCode: number | null; lastCode: number | null; nextCode: number }>(
        'students.renumberCodes',
      );
      toast(
        'success',
        result.renumbered === 0
          ? 'لا يوجد طلاب نشطون لإعادة ترقيمهم'
          : `أُعيد ترقيم ${result.renumbered} طالبًا داخل كل صف بدءًا من ${result.firstCode}`,
      );
      setCodeAction(null);
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setCodeBusy(false);
    }
  };

  const uploadLogo = async () => {
    setLogoBusy(true);
    try {
      const result = await invoke<{ canceled: boolean; fileName: string | null; dataUrl: string | null }>('settings.uploadLogo');
      if (result.canceled) return;
      if (bootstrap) {
        setBootstrap({
          ...bootstrap,
          logoDataUrl: result.dataUrl,
          settings: { ...bootstrap.settings, 'center.logoPath': result.fileName ?? '' },
        });
      }
      setDraft((d) => ({ ...d, 'center.logoPath': result.fileName ?? '' }));
      setBaseline((b) => ({ ...b, 'center.logoPath': result.fileName ?? '' }));
      toast('success', 'تم رفع الشعار وحفظه في مجلد البرنامج');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setLogoBusy(false);
    }
  };

  const removeLogo = async () => {
    setLogoBusy(true);
    try {
      await invoke('settings.removeLogo');
      if (bootstrap) {
        setBootstrap({ ...bootstrap, logoDataUrl: null, settings: { ...bootstrap.settings, 'center.logoPath': '' } });
      }
      setDraft((d) => ({ ...d, 'center.logoPath': '' }));
      setBaseline((b) => ({ ...b, 'center.logoPath': '' }));
      toast('success', 'تمت إزالة الشعار');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setLogoBusy(false);
    }
  };

  const exportSettings = async () => {
    setExportBusy(true);
    try {
      const result = await invoke<{ fileName: string; path: string; keys: number }>('settings.export');
      toast('success', `تم حفظ ${result.keys} إعداد في: ${result.fileName}`);
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setExportBusy(false);
    }
  };

  const applyImportedSettings = async (changed: string[]) => {
    if (changed.length === 0) return;
    setImportOpen(false);
    try {
      const fresh = await invoke<Draft>('settings.get');
      setDraft(fresh);
      setBaseline(fresh);
      setDepositFixed(String(num(fresh['handouts.depositFixedCents'], 5000) / 100));
      if (bootstrap) setBootstrap({ ...bootstrap, settings: fresh });
    } catch (err) {
      toast('error', errorText(err));
    }
    reloadLastChanges();
  };

  const addSpecialSession = async () => {
    if (!specialGroupId) return toast('error', 'اختر المجموعة');
    setGroupsBusy(true);
    try {
      await invoke('sessions.extra', {
        kind: 'extra_linked',
        groupId: Number(specialGroupId),
        date: specialDate,
        startTime: specialStart || undefined,
        endTime: specialEnd || undefined,
      });
      toast('success', 'تمت إضافة الحصة الخاصة');
      setSpecialOpen(false);
      setSpecialStart('');
      setSpecialEnd('');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setGroupsBusy(false);
    }
  };

  const cancelDay = async () => {
    if (cancelReason.trim().length < 3) return toast('error', 'اكتب سبب إلغاء اليوم');
    setGroupsBusy(true);
    try {
      const result = await invoke<{ cancelled: number; skipped: number }>('sessions.cancelDay', {
        date: cancelDate,
        reason: cancelReason.trim(),
      });
      toast('success', `تم إلغاء ${result.cancelled} حصة في هذا اليوم`);
      setCancelDayOpen(false);
      setCancelReason('');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setGroupsBusy(false);
    }
  };

  const generateSessions = async () => {
    setGroupsBusy(true);
    try {
      const from = today();
      const result = await invoke<{ created: number }>('groups.generateSessions', { from, to: addDays(from, 28) });
      toast('success', result.created > 0 ? `تم توليد ${result.created} حصة` : 'الجدول مكتمل بالفعل');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setGroupsBusy(false);
    }
  };

  const openGradeForm = (grade?: Grade) => {
    setGradeForm(
      grade
        ? {
            id: grade.id,
            name: grade.name,
            shortName: grade.shortName,
            subscription: grade.subscriptionPriceCents > 0 ? String(grade.subscriptionPriceCents / 100) : '',
            session: grade.sessionPriceCents > 0 ? String(grade.sessionPriceCents / 100) : '',
            sort: String(grade.sort),
          }
        : { id: null, name: '', shortName: '', subscription: '', session: '', sort: '' },
    );
  };

  const saveGrade = async () => {
    if (!gradeForm) return;
    const name = gradeForm.name.trim();
    const shortName = gradeForm.shortName.trim();
    if (name.length < 2 || shortName.length < 1) return toast('error', 'اكتب اسم الصف واختصاره');
    const subscription = gradeForm.subscription.trim() === '' ? 0 : parseMoneyToCents(gradeForm.subscription);
    const session = gradeForm.session.trim() === '' ? 0 : parseMoneyToCents(gradeForm.session);
    if (subscription == null || session == null) return toast('error', 'أدخل سعرًا صحيحًا');
    const payload = {
      name,
      shortName,
      subscriptionPriceCents: subscription,
      sessionPriceCents: session,
      sort: gradeForm.sort.trim() === '' ? undefined : Number(gradeForm.sort),
    };
    setGradeBusy(true);
    try {
      if (gradeForm.id) await invoke('grades.update', { id: gradeForm.id, ...payload });
      else await invoke('grades.create', payload);
      toast('success', gradeForm.id ? 'تم تحديث الصف' : 'تمت إضافة الصف');
      setGradeForm(null);
      reloadGrades();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setGradeBusy(false);
    }
  };

  const toggleGrade = async (grade: Grade) => {
    setGradeBusy(true);
    try {
      await invoke('grades.update', { id: grade.id, active: !grade.active });
      toast('success', grade.active ? 'تم إيقاف الصف' : 'تم تفعيل الصف');
      reloadGrades();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'GRADE_IN_USE') {
        toast(
          'error',
          `لا يمكن إيقاف الصف: ${grade.studentsCount ?? 0} طالب و${grade.groupsCount ?? 0} مجموعة مرتبطون به`,
        );
      } else {
        toast('error', errorText(err));
      }
    } finally {
      setGradeBusy(false);
    }
  };

  const resetSettings = async () => {
    setBusy(true);
    try {
      const fresh = await invoke<Draft>('settings.reset');
      setDraft(fresh);
      setBaseline(fresh);
      if (bootstrap) setBootstrap({ ...bootstrap, settings: fresh });
      setResetOpen(false);
      toast('success', 'تم إعادة ضبط الإعدادات');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const openCreate = () => {
    setEditingUser(null);
    setMatrix(
      Object.keys(PERMISSION_LABELS).map((key) => ({
        key: key as PermissionKey,
        allowed: SECRETARY_DEFAULTS.includes(key as PermissionKey),
        adminOnly: ADMIN_ONLY_KEYS.includes(key as PermissionKey),
      })),
    );
    setUserForm({ username: '', displayName: '', role: 'secretary', password: '', pin: '', pinLength: 4 });
    setUserError(null);
    setUserPanel('create');
  };

  const openEdit = async (user: UserRow) => {
    setEditingUser(user);
    setUserForm({ username: user.username, displayName: user.displayName, role: user.role, password: '', pin: '', pinLength: user.pinLength ?? 4 });
    setUserError(null);
    setUserPanel('edit');
    try {
      const rows = await invoke<MatrixRow[]>('users.matrix', { userId: user.id });
      setMatrix(rows);
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const saveUser = async () => {
    setUserError(null);
    if (userForm.displayName.trim().length < 2) return setUserError('الاسم المعروض مطلوب');
    if (userPanel === 'create' && !/^[a-zA-Z0-9_.-]{3,40}$/.test(userForm.username.trim())) return setUserError('اسم المستخدم يجب أن يكون 3 أحرف إنجليزية على الأقل');
    if (userPanel === 'create' && userForm.role === 'secretary' && !/^\d{4,6}$/.test(userForm.pin)) return setUserError('رمز الدخول يجب أن يكون من 4 إلى 6 أرقام');
    if (userPanel === 'create' && userForm.role === 'admin' && userForm.password.length < 6) return setUserError('كلمة المرور يجب ألا تقل عن 6 أحرف');
    setBusy(true);
    try {
      const permissions = matrix.filter((row) => row.allowed && !row.adminOnly).map((row) => row.key);
      if (userPanel === 'create') {
        await invoke('users.create', {
          username: userForm.username.trim(),
          displayName: userForm.displayName.trim(),
          role: userForm.role,
          password: userForm.role === 'admin' ? userForm.password : undefined,
          pin: userForm.role === 'secretary' ? userForm.pin : undefined,
          pinLength: userForm.role === 'secretary' ? userForm.pinLength : undefined,
          permissions: userForm.role === 'secretary' ? permissions : undefined,
        });
        toast('success', 'تم إنشاء المستخدم');
      } else if (editingUser) {
        await invoke('users.update', {
          id: editingUser.id,
          displayName: userForm.displayName.trim(),
          permissions: editingUser.role === 'secretary' ? permissions : undefined,
        });
        toast('success', 'تم تحديث المستخدم');
      }
      setUserPanel(null);
      if (settingBool('system.instantRefresh', true)) reloadUsers();
    } catch (err) {
      setUserError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleUserStatus = async (user: UserRow) => {
    if (user.status === 'active' && !askSensitive(`إيقاف المستخدم «${user.displayName}»؟ لن يستطيع الدخول حتى تعيد تفعيله.`)) return;
    try {
      await invoke('users.update', { id: user.id, status: user.status === 'active' ? 'disabled' : 'active' });
      if (settingBool('system.instantRefresh', true)) reloadUsers();
      toast('success', user.status === 'active' ? 'تم إيقاف المستخدم' : 'تم تفعيل المستخدم');
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const resetPin = async () => {
    if (!pinTarget) return;
    if (!/^\d{4,6}$/.test(pinValue)) {
      toast('warning', 'رمز الدخول يجب أن يكون من 4 إلى 6 أرقام');
      return;
    }
    setBusy(true);
    try {
      await invoke('users.resetPin', { id: pinTarget.id, pin: pinValue });
      toast('success', 'تم تعيين رمز دخول جديد');
      setPinTarget(null);
      setPinValue('');
      if (settingBool('system.instantRefresh', true)) reloadUsers();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    if (!passwordTarget) return;
    if (passwordValue.length < 6) {
      toast('warning', 'كلمة المرور يجب ألا تقل عن 6 أحرف');
      return;
    }
    setBusy(true);
    try {
      await invoke('users.resetPassword', { id: passwordTarget.id, password: passwordValue });
      toast('success', 'تم تعيين كلمة مرور جديدة');
      setPasswordTarget(null);
      setPasswordValue('');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const createBackup = async () => {
    setBusy(true);
    try {
      await invoke('backup.create');
      toast('success', 'تم إنشاء نسخة احتياطية');
      reloadBackups();
      reloadBackupInfo();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const openRestore = async (backup: BackupEntry) => {
    setRestorePassword('');
    setRestoreRecoveryKey('');
    try {
      const preview = await invoke<BackupPreview>('backup.preview', { path: backup.path });
      setRestoreTarget(preview);
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const confirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoreBusy(true);
    try {
      await invoke('backup.restore', {
        path: restoreTarget.path,
        password: restorePassword,
        ...(restoreRecoveryKey.trim() ? { recoveryKey: restoreRecoveryKey.trim() } : {}),
      });
      toast('success', 'تم تجهيز الاستعادة — سيعاد تشغيل البرنامج');
      setRestoreTarget(null);
      await invoke('system.restart');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setRestoreBusy(false);
    }
  };

  const confirmResetData = async () => {
    if (resetPhrase.trim() !== 'تصفير البيانات') {
      toast('warning', 'اكتب عبارة التأكيد كما هي: تصفير البيانات');
      return;
    }
    setResetBusy(true);
    try {
      const result = await invoke<{ backup: BackupEntry }>('data.reset', {
        password: resetDataPassword,
        confirmation: resetPhrase,
      });
      setResetDataOpen(false);
      setResetDataPassword('');
      setResetPhrase('');
      toast('success', `تم تصفير بيانات التشغيل — نسخة الأمان: ${result.backup.fileName}`);
      window.setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setResetBusy(false);
    }
  };

  const activeTab = TABS.find((t) => t.key === tab) ?? TABS[0]!;

  return (
    <>
      <PageHeader
        subtitle="إعدادات السنتر والنظام"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="danger" size="sm" icon={<RotateCcw size={15} />} onClick={() => setResetOpen(true)} disabled={!canManage}>
              إعادة ضبط الإعدادات
            </Button>
            <Button variant="secondary" onClick={cancel} disabled={changedKeys.length === 0}>إلغاء</Button>
            <Button data-testid="settings-save" icon={<Save size={16} />} onClick={() => void save()} loading={saving} disabled={!canManage || changedKeys.length === 0}>
              حفظ الإعدادات
            </Button>
          </div>
        }
      />

      {!canManage && <Banner tone="warning" className="mb-3" icon={<Lock size={15} />}>إعدادات النظام متاحة للأدمن فقط.</Banner>}

      <div className="grid grid-cols-[230px_minmax(0,1fr)] items-start gap-3">
        <Card className="p-1.5">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              data-testid={`settings-tab-${item.key}`}
              onClick={() => setTab(item.key)}
              className={`mb-0.5 flex w-full items-center gap-2 rounded-[9px] px-3 py-2.5 text-right text-[12px] font-semibold transition-colors ${
                tab === item.key ? 'bg-primary-50 text-primary-700' : 'text-ink-body hover:bg-neutral-bg'
              }`}
            >
              <span className={tab === item.key ? 'text-primary-700' : 'text-ink-muted'}>{item.icon}</span>
              <span className="flex-1">{item.label}</span>
              {tab === item.key && <span className="h-1.5 w-1.5 rounded-full bg-primary-600" />}
            </button>
          ))}
          <div className="mt-2 border-t border-line/60 p-2">
            <div className="rounded-[8px] bg-app px-2 py-1.5 text-[9px] leading-4 text-ink-muted">
              جميع التغييرات تُسجَّل في سجل العمليات مع المستخدم والوقت.
            </div>
          </div>
        </Card>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between rounded-control border border-line bg-surface px-4 py-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-ink-strong">
              <span className="text-primary-700">{activeTab.icon}</span>
              {activeTab.label}
            </div>
            {changedKeys.length > 0 ? (
              <Chip color="warning" size="sm">{changedKeys.length} تغيير غير محفوظ</Chip>
            ) : (
              <Chip color="success" size="sm">محفوظ</Chip>
            )}
          </div>

          {loading && !settings && <Card className="p-4"><Skeleton className="h-60" /></Card>}

          {settings && (
            <>
              {tab === 'general' && (
                <div className="grid grid-cols-2 gap-3">
                  <Section title="معلومات السنتر">
                    <div className="grid grid-cols-2 gap-3">
                      <Input label="اسم السنتر" value={str(draft['center.name'])} onChange={(e) => set('center.name', e.target.value)} />
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-ink-body">شعار السنتر</span>
                        <div className="flex h-field items-center justify-center rounded-control border border-line bg-surface px-3">
                          {logoDataUrl ? (
                            <img src={logoDataUrl} alt="شعار السنتر" className="h-9 max-w-[70%] object-contain" />
                          ) : (
                            <span className="text-helper text-ink-muted">لا يوجد شعار — يُستخدم الشعار الافتراضي</span>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <Button variant="secondary" size="sm" onClick={() => void uploadLogo()} loading={logoBusy} disabled={!canManage}>
                            رفع شعار (PNG/JPG/SVG حتى 1 ميجا)
                          </Button>
                          {logoDataUrl && (
                            <Button variant="secondary" size="sm" onClick={() => void removeLogo()} disabled={!canManage || logoBusy}>
                              إزالة الشعار
                            </Button>
                          )}
                        </div>
                      </div>
                      <Input label="العملة" value="جنيه مصري (ج.م)" disabled hint="ثابت حسب قرار النظام — المبالغ تُخزَّن بالقروش" />
                      <Input label="السنة الدراسية" value={str(draft['center.schoolYear'])} onChange={(e) => set('center.schoolYear', e.target.value)} />
                    </div>
                    <div>
                      <div className="mb-1.5 text-[11px] font-semibold text-ink-body">أيام الإجازة الأسبوعية</div>
                      <div className="flex flex-wrap gap-1.5">
                        {DAYS.map((day) => {
                          const offDays = Array.isArray(draft['center.offDays']) ? (draft['center.offDays'] as string[]) : [];
                          const checked = offDays.includes(day.key);
                          return (
                            <button
                              key={day.key}
                              type="button"
                              data-testid={`off-day-${day.key}`}
                              aria-pressed={checked}
                              onClick={() => set('center.offDays', checked ? offDays.filter((d) => d !== day.key) : [...offDays, day.key])}
                              className={`rounded-chip border px-2.5 py-1 text-[11px] font-semibold ${
                                checked ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line text-ink-muted'
                              }`}
                            >
                              {day.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <TimeField label="بداية العمل" value={str(draft['center.workStart'])} onChange={(value) => set('center.workStart', value)} />
                      <TimeField label="نهاية العمل" value={str(draft['center.workEnd'])} onChange={(value) => set('center.workEnd', value)} />
                    </div>
                  </Section>

                  <Section title="الإعدادات العامة">
                    <div className="grid grid-cols-2 gap-3">
                      <Select label="اللغة" value="ar" onChange={() => undefined} disabled options={[{ value: 'ar', label: 'العربية' }]} />
                      <Select
                        label="المنطقة الزمنية"
                        value={str(draft['general.timezone'])}
                        onChange={(e) => set('general.timezone', e.target.value)}
                        options={[
                          { value: 'Africa/Cairo', label: 'القاهرة (UTC +02:00)' },
                          { value: 'Asia/Riyadh', label: 'الرياض (UTC +03:00)' },
                        ]}
                      />
                      <Select
                        label="تنسيق التاريخ"
                        value={str(draft['general.dateFormat'])}
                        onChange={(e) => set('general.dateFormat', e.target.value)}
                        options={[
                          { value: 'YYYY/MM/DD', label: 'YYYY/MM/DD' },
                          { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
                        ]}
                      />
                      <Select
                        label="تنسيق الوقت"
                        value={str(draft['general.timeFormat'], '12h')}
                        onChange={(e) => set('general.timeFormat', e.target.value)}
                        options={[
                          { value: '12h', label: '12 ساعة (ص/م)' },
                          { value: '24h', label: '24 ساعة' },
                        ]}
                      />
                    </div>
                  </Section>

                  <Section title="خيارات العمل">
                    <SwitchRow label="منع العمل بعد وقت الإغلاق" checked={bool(draft['general.preventWorkAfterClose'])} onChange={(v) => set('general.preventWorkAfterClose', v)} />
                    <div className="flex items-end gap-3">
                      <div className="flex-1">
                        <SwitchRow label="قفل الشاشة بعد فترة خمول" checked={num(draft['general.idleLockMinutes'], 15) > 0} onChange={(v) => set('general.idleLockMinutes', v ? 15 : 1)} />
                      </div>
                      <Input label="مدة الخمول (دقيقة)" type="number" min={1} max={240} value={String(num(draft['general.idleLockMinutes'], 15))} onChange={(e) => set('general.idleLockMinutes', Number(e.target.value))} className="w-28 num" />
                    </div>
                    <SwitchRow label="عرض التنبيهات الفورية" checked={bool(draft['general.liveAlerts'])} onChange={(v) => set('general.liveAlerts', v)} />
                  </Section>

                  <Section title="إعدادات النظام">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[12px] text-ink-body">تسجيل العمليات في السجل</span>
                      <Chip size="sm" color="success">مفعّل دائمًا</Chip>
                    </div>
                    <SwitchRow label="تأكيد العمليات الحساسة" checked={bool(draft['system.confirmSensitive'])} onChange={(v) => set('system.confirmSensitive', v)} />
                    <SwitchRow label="إظهار التلميحات" checked={bool(draft['system.showHints'])} onChange={(v) => set('system.showHints', v)} />
                    <SwitchRow label="تشغيل الأصوات" checked={bool(draft['system.sounds'])} onChange={(v) => set('system.sounds', v)} />
                    <SwitchRow label="التحديث الفوري للبيانات" checked={bool(draft['system.instantRefresh'])} onChange={(v) => set('system.instantRefresh', v)} />
                  </Section>

                  <Section title="الهوية البصرية">
                    <div className="grid grid-cols-2 gap-3">
                      <ColorField label="اللون الأساسي" value={str(draft['theme.primary'], '#2563EB')} onChange={(v) => set('theme.primary', v)} />
                      <ColorField label="اللون الثانوي" value={str(draft['theme.secondary'], '#10B981')} onChange={(v) => set('theme.secondary', v)} />
                    </div>
                    <Select
                      label="نمط النظام"
                      value={str(draft['theme.mode'], 'light')}
                      onChange={(e) => set('theme.mode', e.target.value)}
                      options={[
                        { value: 'light', label: 'فاتح' },
                        { value: 'dark', label: 'داكن' },
                      ]}
                    />
                    <div className="flex items-end gap-3">
                      <div className="flex-1">
                        <div className="text-[11px] font-semibold text-ink-body">حجم الخط</div>
                        <input type="range" min={85} max={125} step={5} value={num(draft['theme.fontScale'], 100)} onChange={(e) => set('theme.fontScale', Number(e.target.value))} className="mt-2 w-full accent-[var(--color-primary-600)]" />
                      </div>
                      <span className="num text-xs font-bold text-ink-strong">{num(draft['theme.fontScale'], 100)}%</span>
                    </div>
                    <Select
                      label="ترتيب الكيباد"
                      value={str(draft['theme.keypadOrder'], 'calc')}
                      onChange={(e) => set('theme.keypadOrder', e.target.value)}
                      options={[
                        { value: 'calc', label: 'آلة حاسبة (7 8 9)' },
                        { value: 'asc', label: 'تصاعدي (1 2 3)' },
                      ]}
                    />
                  </Section>

                  <Section title="منطقة الخطر" tone="danger">
                    <DangerRow
                      label="تصفير بيانات التشغيل"
                      description="يحذف الطلاب والمجموعات والحضور والمدفوعات والمصروفات والمذكرات والامتحانات — مع نسخة أمان إجبارية."
                      actionLabel="تصفير"
                      onClick={() => {
                        setResetDataPassword('');
                        setResetPhrase('');
                        setResetDataOpen(true);
                      }}
                    />
                    <DangerRow
                      label="إعادة ضبط الإعدادات"
                      description="إرجاع كل الإعدادات إلى القيم الافتراضية."
                      actionLabel="إعادة ضبط"
                      onClick={() => setResetOpen(true)}
                    />
                    <DangerRow
                      label="قفل البرنامج الآن"
                      description="إغلاق الجلسة الحالية وطلب تسجيل الدخول مجددًا."
                      actionLabel="قفل"
                      onClick={() => void invoke('auth.lock').catch(() => undefined)}
                    />
                  </Section>
                </div>
              )}

              {tab === 'accounts' && (
                <div className="flex flex-col gap-3">
                  <Card className="overflow-hidden">
                    <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                      <h3 className="text-sm font-bold text-ink-strong">المستخدمون</h3>
                      <Button size="sm" icon={<Plus size={14} />} onClick={openCreate} disabled={!canUsers}>إضافة سكرتير</Button>
                    </div>
                    <table className="w-full text-right">
                      <thead className="bg-tablehead text-[11px] text-ink-muted">
                        <tr className="h-9">
                          <th className="px-3 font-semibold">الاسم</th>
                          <th className="px-3 font-semibold">اسم المستخدم</th>
                          <th className="px-3 font-semibold">الدور</th>
                          <th className="px-3 font-semibold">الحالة</th>
                          <th className="px-3 font-semibold">آخر دخول</th>
                          <th className="px-3 font-semibold">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(users ?? []).map((user) => (
                          <tr key={user.id} className="h-12 border-b border-line/50 text-xs">
                            <td className="px-3 font-semibold text-ink-strong">{user.displayName}</td>
                            <td className="px-3 text-ink-muted">{user.username}</td>
                            <td className="px-3"><Chip size="sm" color={user.role === 'admin' ? 'purple' : 'primary'}>{user.role === 'admin' ? 'مدير' : 'سكرتير'}</Chip></td>
                            <td className="px-3"><Chip size="sm" color={user.status === 'active' ? 'success' : 'neutral'}>{user.status === 'active' ? 'نشط' : 'موقوف'}</Chip></td>
                            <td className="num px-3 text-[10px] text-ink-muted">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : '—'}</td>
                            <td className="px-3">
                              <div className="flex items-center gap-1">
                                <Button size="sm" variant="secondary" onClick={() => void openEdit(user)}>تعديل</Button>
                                <Button size="sm" variant="secondary" onClick={() => { setPinTarget(user); setPinValue(''); }} disabled={user.role !== 'secretary'}>رمز</Button>
                                <Button size="sm" variant="secondary" onClick={() => { setPasswordTarget(user); setPasswordValue(''); }} disabled={user.role !== 'admin'}>كلمة سر</Button>
                                <Button size="sm" variant={user.status === 'active' ? 'danger' : 'success'} onClick={() => void toggleUserStatus(user)}>
                                  {user.status === 'active' ? 'إيقاف' : 'تفعيل'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {(users ?? []).length === 0 && <tr><td colSpan={6}><EmptyState title="لا يوجد مستخدمون" /></td></tr>}
                      </tbody>
                    </table>
                  </Card>
                  <Banner tone="info">
                    لا يتم حذف المستخدمين نهائيًا — الإيقاف يمنع الدخول ويحفظ سجل العمليات. الصلاحيات الإدارية لا تُمنح للسكرتير.
                  </Banner>
                </div>
              )}

              {tab === 'students' && (
                <Section title="الطلاب والكود">
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="رقم بداية الكود (لكل صف)" type="number" value={String(num(draft['students.codeStart'], 1001))} onChange={(e) => set('students.codeStart', Number(e.target.value))} className="num" />
                    <Input label="عدد أرقام الكود" type="number" min={1} max={8} value={String(num(draft['students.codeDigits'], 4))} onChange={(e) => set('students.codeDigits', Number(e.target.value))} className="num" />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-ink-body">منع تكرار الكود</span>
                    <Chip size="sm" color="success">مفعّل دائمًا</Chip>
                  </div>
                  <Banner tone="info">
                    كل صف دراسي يرقّم طلابه بنفسه: إذا وصلت «أولى ثانوي» إلى 200 يبدأ أول طالب في «ثانية ثانوي» من رقم البداية.
                    تغيير رقم البداية يسري على الطلاب الجدد فقط، ولا يغيّر أكواد الطلاب الحاليين. «عدد الأرقام» يتحكم في شكل الطباعة واللصق.
                  </Banner>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      data-testid="code-reset-sequence"
                      disabled={!canManage || codeBusy || changedKeys.includes('students.codeStart')}
                      onClick={() => setCodeAction('reset')}
                    >
                      بدء الترقيم من الرقم المحدد
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      data-testid="code-renumber"
                      disabled={!canManage || codeBusy || changedKeys.includes('students.codeStart')}
                      onClick={() => setCodeAction('renumber')}
                    >
                      إعادة ترقيم الطلاب الحاليين
                    </Button>
                    {changedKeys.includes('students.codeStart') && (
                      <span className="text-[10px] font-semibold text-warning">احفظ رقم البداية أولًا ثم طبّقه.</span>
                    )}
                  </div>
                </Section>
              )}

              {tab === 'attendance' && (
                <div className="grid grid-cols-2 gap-3">
                  <Section title="وسائل التسجيل">
                    <SwitchRow label="تفعيل الباركود" checked={bool(draft['attendance.barcodeEnabled'], true)} onChange={(v) => set('attendance.barcodeEnabled', v)} />
                    <SwitchRow label="تفعيل الكيباد" checked={bool(draft['attendance.keypadEnabled'], true)} onChange={(v) => set('attendance.keypadEnabled', v)} />
                    <SwitchRow label="تسجيل «متأخر»" checked={bool(draft['attendance.allowLate'])} onChange={(v) => set('attendance.allowLate', v)} />
                    <SwitchRow label="تفعيل التعويض" checked={bool(draft['attendance.makeupEnabled'], true)} onChange={(v) => set('attendance.makeupEnabled', v)} />
                    <SwitchRow label="تفعيل أصوات الحضور" checked={bool(draft['attendance.soundsEnabled'], true)} onChange={(v) => set('attendance.soundsEnabled', v)} />
                  </Section>
                  <Section title="التنبيهات والقواعد">
                    <div className="grid grid-cols-2 gap-3">
                      <Input label="عدد الغيابات للتنبيه" type="number" min={1} max={30} value={String(num(draft['attendance.absenceThreshold'], 4))} onChange={(e) => set('attendance.absenceThreshold', Number(e.target.value))} className="num" />
                      <Input label="الغيابات المتتالية" type="number" min={1} max={20} value={String(num(draft['attendance.consecutiveAbsenceThreshold'], 3))} onChange={(e) => set('attendance.consecutiveAbsenceThreshold', Number(e.target.value))} className="num" />
                    </div>
                    <SwitchRow label="تحذير خارج المجموعة" checked={bool(draft['attendance.outsideGroupWarning'], true)} onChange={(v) => set('attendance.outsideGroupWarning', v)} />
                    <SwitchRow label="منع حضور المتأخر في الدفع" checked={bool(draft['attendance.blockLatePayment'])} onChange={(v) => set('attendance.blockLatePayment', v)} />
                  </Section>
                </div>
              )}

              {tab === 'collection' && (
                <div className="grid grid-cols-2 gap-3">
                  <Section title="نظام التحصيل">
                    <Select
                      label="نظام الدفع"
                      value={str(draft['collection.mode'], 'monthly')}
                      onChange={(e) => set('collection.mode', e.target.value)}
                      options={[
                        { value: 'monthly', label: 'شهري — سعر لكل صف' },
                        { value: 'per_session', label: 'بالحصة — سعر الحصة' },
                      ]}
                    />
                    <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
                      {str(draft['collection.mode'], 'monthly') === 'monthly'
                        ? 'في النظام الشهري يُحصَّل سعر الاشتراك الشهري للصف، وتُسجَّل الحصص للحضور فقط. تغيير النظام لا يغيّر الدفعات السابقة.'
                        : 'في نظام الحصص يُحصَّل سعر الحصة مضروبًا في عدد الحصص، ويُتابع رصيد الحصص لكل طالب. تغيير النظام لا يغيّر الدفعات السابقة.'}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Input label="فترة السماح (يوم)" type="number" min={0} max={31} value={String(num(draft['collection.graceDays'], 7))} onChange={(e) => set('collection.graceDays', Number(e.target.value))} className="num" />
                      <Input label="الحصص المسموح بدينها" type="number" min={0} max={30} value={String(num(draft['collection.debtSessions'], 1))} onChange={(e) => set('collection.debtSessions', Number(e.target.value))} className="num" />
                      <Input label="بدء الاستحقاق بعد يوم" type="number" min={1} max={28} value={String(num(draft['collection.startAfterDay'], 15))} onChange={(e) => set('collection.startAfterDay', Number(e.target.value))} className="num" />
                    </div>
                    <SwitchRow label="تسجيل الدفع من الحضور" checked={bool(draft['collection.payFromAttendance'], true)} onChange={(v) => set('collection.payFromAttendance', v)} />
                    <SwitchRow
                      label="أزرار العمليات بجانب الكيباد"
                      checked={bool(draft['collection.operationButtons'], true)}
                      onChange={(v) => set('collection.operationButtons', v)}
                    />
                    <SwitchRow label="طباعة الإيصال" checked={bool(draft['collection.printReceipt'])} onChange={(v) => set('collection.printReceipt', v)} />
                  </Section>
                  <Section title="الإعفاء وحجز المذكرات">
                    <SwitchRow label="تفعيل الإعفاء" checked={bool(draft['collection.exemptionEnabled'], true)} onChange={(v) => set('collection.exemptionEnabled', v)} />
                    <Select
                      label="نوع الإعفاء"
                      value={str(draft['collection.exemptionType'], 'both')}
                      onChange={(e) => set('collection.exemptionType', e.target.value)}
                      options={[
                        { value: 'full', label: 'كامل' },
                        { value: 'percent', label: 'نسبة' },
                        { value: 'both', label: 'كامل ونسبة' },
                      ]}
                    />
                    <Select
                      label="نمط حجز المذكرة"
                      value={str(draft['collection.reservationMode'], 'none')}
                      onChange={(e) => set('collection.reservationMode', e.target.value)}
                      options={[
                        { value: 'none', label: 'بدون حجز' },
                        { value: 'deposit', label: 'عربون' },
                        { value: 'full', label: 'دفع كامل' },
                      ]}
                    />
                    <Banner tone="info">الإعفاء من صلاحيات الأدمن فقط، وكل تغيير يُسجَّل في سجل العمليات.</Banner>
                  </Section>
                  <Section title="اشتراك الشهر الأول">
                    {/* REPAIR_PHASE8 §5 (N-06, N-15) — admin only. */}
                    <SwitchRow
                      label="تحصيل الأشهر الفائتة"
                      checked={bool(draft['collection.allowArrears'], true)}
                      onChange={(v) => set('collection.allowArrears', v)}
                    />
                    <Select
                      label="الطالب الجديد"
                      value={str(draft['collection.lateJoinMode'], 'prorate')}
                      onChange={(e) => set('collection.lateJoinMode', e.target.value)}
                      options={[
                        { value: 'prorate', label: 'اشتراك جزئي (حسب اليوم)' },
                        { value: 'next_month', label: 'يبدأ الشهر القادم بعد يوم محدد' },
                        { value: 'full', label: 'شهر كامل دائمًا' },
                      ]}
                    />
                    <Select
                      label="طريقة حساب الجزئي"
                      value={str(draft['collection.prorateMethod'], 'half')}
                      onChange={(e) => set('collection.prorateMethod', e.target.value)}
                      options={[
                        { value: 'half', label: 'نصف الشهر' },
                        { value: 'daily', label: 'بالأيام المتبقية' },
                        { value: 'sessions', label: 'بحصص المجموعة المتبقية' },
                      ]}
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        label="شهر كامل حتى يوم"
                        type="number"
                        min={1}
                        max={28}
                        className="num"
                        value={String(num(draft['collection.fullMonthUntilDay'], 15))}
                        onChange={(e) => set('collection.fullMonthUntilDay', Number(e.target.value))}
                      />
                      <Input
                        label="الشهر القادم بعد يوم"
                        type="number"
                        min={1}
                        max={31}
                        className="num"
                        value={String(num(draft['collection.nextMonthAfterDay'], 25))}
                        onChange={(e) => set('collection.nextMonthAfterDay', Number(e.target.value))}
                      />
                      <Input
                        label="التقريب (قرش)"
                        type="number"
                        min={1}
                        max={10000}
                        className="num"
                        value={String(num(draft['collection.prorateRounding'], 100))}
                        onChange={(e) => set('collection.prorateRounding', Number(e.target.value))}
                      />
                    </div>
                    <Banner tone="info">
                      معاينة: انضمام يوم 20 بسعر {formatMoney(grades?.[0]?.subscriptionPriceCents ?? 40000)}{' '}
                      {str(draft['collection.prorateMethod'], 'half') === 'half'
                        ? `← ${formatMoney(Math.round((grades?.[0]?.subscriptionPriceCents ?? 40000) / 2))}`
                        : '← يُحسب تلقائيًا حسب الطريقة والشهر'}
                      . يُجمَّد قرار الشهر الأول على الطالب عند التسجيل، وتُقفل بعد أول دفعة.
                    </Banner>
                  </Section>
                  <div className="col-span-2">
                    <Section title="الصفوف والأسعار">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-ink-muted">
                          الأسعار بالجنيه وتُطبَّق على الدفعات الجديدة فقط؛ الدفعات السابقة تحتفظ بالمبلغ المسجّل وقت الدفع.
                        </p>
                        <Button data-testid="grade-add" size="sm" icon={<Plus size={14} />} onClick={() => openGradeForm()}>
                          إضافة صف
                        </Button>
                      </div>
                      {!canMoney && <Banner tone="info">أسعار الصفوف تظهر لمن لديه صلاحية عرض المبالغ فقط.</Banner>}
                      {gradeForm && (
                        <div className="rounded-card border border-primary-600/30 bg-primary-50/40 p-3">
                          <div className="grid grid-cols-2 gap-3">
                            <Input
                              data-testid="grade-name"
                              label="اسم الصف"
                              value={gradeForm.name}
                              onChange={(e) => setGradeForm({ ...gradeForm, name: e.target.value })}
                              autoFocus
                            />
                            <Input
                              data-testid="grade-short"
                              label="الاختصار"
                              value={gradeForm.shortName}
                              onChange={(e) => setGradeForm({ ...gradeForm, shortName: e.target.value })}
                            />
                            <Input
                              data-testid="grade-subscription-price"
                              label="سعر الاشتراك الشهري (ج.م)"
                              inputMode="decimal"
                              className="num"
                              value={gradeForm.subscription}
                              onChange={(e) => setGradeForm({ ...gradeForm, subscription: e.target.value })}
                            />
                            <Input
                              data-testid="grade-session-price"
                              label="سعر الحصة (ج.م)"
                              inputMode="decimal"
                              className="num"
                              value={gradeForm.session}
                              onChange={(e) => setGradeForm({ ...gradeForm, session: e.target.value })}
                            />
                            <Input
                              data-testid="grade-sort"
                              label="الترتيب"
                              type="number"
                              min={0}
                              className="num"
                              value={gradeForm.sort}
                              onChange={(e) => setGradeForm({ ...gradeForm, sort: e.target.value })}
                            />
                          </div>
                          <div className="mt-3 flex items-center justify-end gap-2">
                            <span className="me-auto text-[10px] text-ink-muted">
                              {str(draft['collection.mode'], 'monthly') === 'monthly'
                                ? 'سعر الاشتراك مطلوب في النظام الشهري.'
                                : 'سعر الحصة مطلوب في نظام الحصص.'}
                            </span>
                            <Button variant="secondary" size="sm" onClick={() => setGradeForm(null)}>
                              إلغاء
                            </Button>
                            <Button data-testid="grade-save" size="sm" onClick={() => void saveGrade()} loading={gradeBusy}>
                              حفظ الصف
                            </Button>
                          </div>
                        </div>
                      )}
                      {!grades && <Skeleton className="h-24" />}
                      {grades && grades.length === 0 && (
                        <EmptyState title="لا توجد صفوف" description="أضف أول صف من زر «إضافة صف»." icon={<GraduationCap size={24} />} />
                      )}
                      {grades && grades.length > 0 && (
                        <div className="overflow-hidden rounded-card border border-line">
                          <table className="w-full text-right">
                            <thead className="bg-tablehead text-[11px] font-semibold text-ink-muted">
                              <tr>
                                <th className="px-3 py-2">الصف</th>
                                <th className="px-3 py-2">الاشتراك</th>
                                <th className="px-3 py-2">الحصة</th>
                                <th className="px-3 py-2">الطلاب</th>
                                <th className="px-3 py-2">المجموعات</th>
                                <th className="px-3 py-2">الحالة</th>
                                <th className="px-3 py-2" />
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line/60">
                              {grades.map((grade) => (
                                <tr key={grade.id} data-testid="grade-row" className={grade.active ? '' : 'opacity-60'}>
                                  <td className="px-3 py-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[13px] font-semibold text-ink-strong">{grade.name}</span>
                                      <Chip color="primary">{grade.shortName}</Chip>
                                    </div>
                                  </td>
                                  <td className="num px-3 py-2 text-[12px] text-ink-body">
                                    {canMoney ? formatMoney(grade.subscriptionPriceCents) : '—'}
                                  </td>
                                  <td className="num px-3 py-2 text-[12px] text-ink-body">
                                    {canMoney ? formatMoney(grade.sessionPriceCents) : '—'}
                                  </td>
                                  <td className="num px-3 py-2 text-[12px] text-ink-body">{grade.studentsCount ?? 0}</td>
                                  <td className="num px-3 py-2 text-[12px] text-ink-body">{grade.groupsCount ?? 0}</td>
                                  <td className="px-3 py-2">
                                    <Chip color={grade.active ? 'success' : 'neutral'}>{grade.active ? 'نشط' : 'موقوف'}</Chip>
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="flex items-center justify-end gap-1">
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`تعديل ${grade.name}`}
                                        title="تعديل"
                                        onClick={() => openGradeForm(grade)}
                                      >
                                        <Pencil size={14} />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={grade.active ? `إيقاف ${grade.name}` : `تفعيل ${grade.name}`}
                                        title={grade.active ? 'إيقاف' : 'تفعيل'}
                                        loading={gradeBusy}
                                        onClick={() => void toggleGrade(grade)}
                                      >
                                        <Power size={14} />
                                      </Button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </Section>
                  </div>
                </div>
              )}

              {tab === 'groups' && (
                <div className="flex flex-col gap-3">
                  <Section title="المجموعات والحصص">
                    <SwitchRow label="منع تعارض الأوقات" checked={bool(draft['groups.preventTimeConflict'], true)} onChange={(v) => set('groups.preventTimeConflict', v)} />
                    <Banner tone="info">إنشاء المجموعات وتعديل الأيام والأوقات يتم من شاشة «المجموعات» أو من إدارة المجموعات.</Banner>
                    <div className="flex flex-wrap gap-2">
                      <Button data-testid="settings-open-groups" variant="secondary" onClick={() => navigate('groups')}>فتح شاشة المجموعات</Button>
                      <Button data-testid="settings-generate-sessions" variant="secondary" onClick={() => void generateSessions()} loading={groupsBusy}>
                        توليد حصص 28 يومًا
                      </Button>
                    </div>
                  </Section>
                  <Section title="استثناءات الجدول">
                    <Banner tone="info">«إضافة يوم خاص» تنشئ حصة إضافية لتاريخ محدد، و«إلغاء يوم» يلغي كل الحصص القادمة في تاريخ محدد بسبب إلزامي.</Banner>
                    <div className="flex flex-wrap gap-2">
                      <Button data-testid="settings-special-day" icon={<Plus size={15} />} onClick={() => setSpecialOpen(true)}>
                        إضافة يوم خاص
                      </Button>
                      <Button data-testid="settings-cancel-day" variant="danger" onClick={() => setCancelDayOpen(true)}>
                        إلغاء يوم
                      </Button>
                    </div>
                  </Section>
                </div>
              )}

              {tab === 'handouts' && (
                <>
                  <Section title="المذكرات">
                    <SwitchRow label="حجز قبل الدفع" checked={bool(draft['handouts.allowReserveBeforePay'], true)} onChange={(v) => set('handouts.allowReserveBeforePay', v)} />
                    <SwitchRow label="منع التسليم بدون دفع" checked={bool(draft['handouts.blockDeliveryWithoutPayment'])} onChange={(v) => set('handouts.blockDeliveryWithoutPayment', v)} />
                    <Input label="اعتبار الحجز متأخرًا بعد (يوم)" type="number" min={1} max={60} value={String(num(draft['handouts.reserveLateDays'], 7))} onChange={(e) => set('handouts.reserveLateDays', Number(e.target.value))} className="w-48 num" />
                    <Button variant="secondary" onClick={() => navigate('handouts')}>فتح شاشة المذكرات</Button>
                  </Section>
                  <Section title="العربون">
                    {!canMoney ? (
                      <Banner tone="info">إعدادات العربون تظهر لمن لديه صلاحية عرض المبالغ فقط.</Banner>
                    ) : (
                      <>
                        <Select
                          data-testid="handout-deposit-type"
                          label="نوع العربون"
                          value={str(draft['handouts.depositType'], 'percent')}
                          onChange={(e) => set('handouts.depositType', e.target.value)}
                          options={[
                            { value: 'percent', label: 'نسبة من سعر المذكرة' },
                            { value: 'fixed', label: 'مبلغ ثابت' },
                          ]}
                        />
                        {str(draft['handouts.depositType'], 'percent') === 'percent' ? (
                          <Input
                            data-testid="handout-deposit-percent"
                            label="نسبة العربون %"
                            type="number"
                            min={1}
                            max={99}
                            value={String(num(draft['handouts.depositPercent'], 25))}
                            onChange={(e) => set('handouts.depositPercent', Number(e.target.value))}
                            className="w-48 num"
                          />
                        ) : (
                          <Input
                            data-testid="handout-deposit-fixed"
                            label="قيمة العربون (ج.م)"
                            inputMode="decimal"
                            value={depositFixed}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setDepositFixed(raw);
                              const cents = parseMoneyToCents(raw);
                              if (cents != null && cents >= 1) set('handouts.depositFixedCents', cents);
                            }}
                            className="w-48 num"
                          />
                        )}
                        <Banner tone="info">العربون يُحصَّل مع الحجز، ويُسدَّد الباقي عند الدفع. نمط الحجز (بدون / عربون / دفع كامل) يُختار من تبويب «التحصيل».</Banner>
                      </>
                    )}
                  </Section>
                </>
              )}

              {tab === 'exams' && (
                <Section title="الامتحانات">
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="درجة النجاح %" type="number" min={1} max={100} value={String(num(draft['exams.passPercent'], 50))} onChange={(e) => set('exams.passPercent', Number(e.target.value))} className="num" />
                    <Input label="حد اللون الأخضر %" type="number" min={1} max={100} value={String(num(draft['exams.greenAtLeastPct'], 85))} onChange={(e) => set('exams.greenAtLeastPct', Number(e.target.value))} className="num" />
                  </div>
                  <Banner tone="info">تُستخدم هذه القيم في شرائح توزيع الدرجات وتقييم الامتحانات.</Banner>
                  <Section title="المتابعات">
                    <Input
                      label="الدرجة العظمى الافتراضية للمتابعة"
                      type="number"
                      min={1}
                      max={1000}
                      value={String(num(draft['followups.defaultMaxDegree'], 10))}
                      onChange={(e) => set('followups.defaultMaxDegree', Number(e.target.value))}
                      className="num"
                    />
                    <Banner tone="info">تُستخدم كقيمة مبدئية في نافذة إنشاء المتابعة اليومية أو الأسبوعية.</Banner>
                  </Section>
                </Section>
              )}

              {tab === 'analytics' && (
                <div className="grid grid-cols-2 gap-3">
                  <Section title="نسب Score">
                    <div className="grid grid-cols-2 gap-3">
                      <Input label="وزن الدرجات %" type="number" min={0} max={100} value={String(num(draft['analytics.degreeWeight'], 70))} onChange={(e) => set('analytics.degreeWeight', Number(e.target.value))} className="num" />
                      <Input label="وزن الحضور %" type="number" min={0} max={100} value={String(num(draft['analytics.attendanceWeight'], 30))} onChange={(e) => set('analytics.attendanceWeight', Number(e.target.value))} className="num" />
                      <Input label="حد خطر حضور المجموعة %" type="number" min={0} max={100} value={String(num(draft['analytics.riskAttendancePercent'], 70))} onChange={(e) => set('analytics.riskAttendancePercent', Number(e.target.value))} className="num" />
                      <Input label="نقاط التراجع" type="number" min={1} max={100} value={String(num(draft['analytics.declinePoints'], 10))} onChange={(e) => set('analytics.declinePoints', Number(e.target.value))} className="num" />
                    </div>
                    <div className="mt-3 text-[10px] font-semibold text-ink-muted">توزيع جزء الدرجات بين الامتحانات والمتابعات</div>
                    <div className="mt-1.5 grid grid-cols-2 gap-3">
                      <Input label="نسبة الامتحانات من الدرجات %" type="number" min={0} max={100} value={String(num(draft['analytics.examsShare'], 60))} onChange={(e) => set('analytics.examsShare', Number(e.target.value))} className="num" />
                      <Input label="نسبة المتابعات من الدرجات %" type="number" min={0} max={100} value={String(num(draft['analytics.followupsShare'], 40))} onChange={(e) => set('analytics.followupsShare', Number(e.target.value))} className="num" />
                      <Input label="نسبة المتابعة اليومية %" type="number" min={0} max={100} value={String(num(draft['analytics.dailyShare'], 50))} onChange={(e) => set('analytics.dailyShare', Number(e.target.value))} className="num" />
                      <Input label="نسبة المتابعة الأسبوعية %" type="number" min={0} max={100} value={String(num(draft['analytics.weeklyShare'], 50))} onChange={(e) => set('analytics.weeklyShare', Number(e.target.value))} className="num" />
                    </div>
                    <Banner tone="info">تُطبَّع النسب تلقائيًا عند حساب Score، فمجموع 100 ليس شرطًا. وإن لم توجد متابعات تبقى درجات الامتحانات كما هي.</Banner>
                  </Section>
                  <Section title="أنواع التنبيهات">
                    <SwitchRow label="تنبيهات الدفع" checked={bool(draft['alerts.payment'], true)} onChange={(v) => set('alerts.payment', v)} />
                    <SwitchRow label="تنبيهات الغياب" checked={bool(draft['alerts.absence'], true)} onChange={(v) => set('alerts.absence', v)} />
                    <SwitchRow label="تنبيهات المذكرات" checked={bool(draft['alerts.handouts'], true)} onChange={(v) => set('alerts.handouts', v)} />
                    <SwitchRow label="تنبيه حضور المجموعات" checked={bool(draft['alerts.groupAttendance'], true)} onChange={(v) => set('alerts.groupAttendance', v)} />
                  </Section>
                </div>
              )}

              {tab === 'archive' && (
                <Section title="الأرشيف">
                  <InfoLine label="مدة الاحتفاظ" value="دائم" />
                  <Banner tone="info">لا تُحذف سجلات العمل نهائيًا — أرشفة الطلاب لا تحذف حضورهم أو مدفوعاتهم.</Banner>
                  <Button variant="secondary" onClick={() => navigate('archive')}>فتح الأرشيف</Button>
                </Section>
              )}

              {tab === 'backup' && (
                <div className="grid grid-cols-2 gap-3">
                  <Section title="إعدادات النسخ الاحتياطي">
                    <SwitchRow label="نسخ احتياطي يومي" checked={bool(draft['backup.dailyEnabled'], true)} onChange={(v) => set('backup.dailyEnabled', v)} />
                    <div className="grid grid-cols-2 gap-3">
                      <TimeField label="وقت النسخ اليومي" value={str(draft['backup.dailyTime'], '22:00')} onChange={(value) => set('backup.dailyTime', value)} />
                      <Input label="عدد النسخ المحتفظ بها" type="number" min={7} max={365} value={String(num(draft['backup.retention'], 14))} onChange={(e) => set('backup.retention', Number(e.target.value))} className="num" />
                    </div>
                    <Input label="مكان النسخ" value={str(draft['backup.location'])} onChange={(e) => set('backup.location', e.target.value)} placeholder="المسار الافتراضي (قرص آخر إن وجد)" />
                    {backupInfo?.warning && <Banner tone="warning">{backupInfo.warning}</Banner>}
                    <InfoLine label="المسار الفعلي" value={backupInfo?.dir ?? '—'} />
                    <Button icon={<Database size={15} />} onClick={() => void createBackup()} loading={busy} disabled={!canBackup}>إنشاء نسخة الآن</Button>
                  </Section>
                  <Section title="النسخ المتاحة">
                    {(backups ?? []).slice(0, 6).map((backup) => (
                      <div key={backup.path} className="flex items-center justify-between gap-2 border-b border-line/50 py-2 last:border-0">
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-semibold text-ink-body">{backup.fileName}</div>
                          <div className="num text-[9px] text-ink-faint">{formatDateTime(backup.at)} · {(backup.size / 1024 / 1024).toFixed(1)} MB</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Chip size="sm" color={backup.integrityOk ? 'success' : 'danger'}>{backup.integrityOk ? 'سليمة' : 'تحتاج فحص'}</Chip>
                          {canBackup && backup.status === 'success' && (
                            <Button variant="secondary" size="sm" onClick={() => void openRestore(backup)}>استعادة</Button>
                          )}
                        </div>
                      </div>
                    ))}
                    {(backups ?? []).length === 0 && <EmptyState title="لا توجد نسخ" description="أنشئ نسخة احتياطية الآن" />}
                    <Button variant="secondary" onClick={() => navigate('system')}>إدارة النسخ من معلومات النظام</Button>
                  </Section>
                </div>
              )}

              {tab === 'security' && (
                <div className="grid grid-cols-2 gap-3">
                  <Section title="الترخيص">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-muted">الحالة</span>
                      <Chip color={bootstrap?.license.status === 'active' ? 'success' : 'warning'}>{bootstrap?.license.status === 'active' ? 'مفعل' : bootstrap?.license.status === 'grace' ? 'فترة سماح' : bootstrap?.license.status === 'expired' ? 'منتهي' : 'غير مفعل'}</Chip>
                    </div>
                    <InfoLine label="الجهاز" value={bootstrap?.license.deviceIdFormatted ?? '—'} />
                    <InfoLine label="تاريخ التفعيل" value={bootstrap?.license.activatedAt ? formatDateTime(bootstrap.license.activatedAt) : '—'} />
                    <InfoLine label="تاريخ الانتهاء" value={bootstrap?.license.expiresAt ?? '—'} />
                    <InfoLine
                      label="الأيام المتبقية"
                      value={
                        bootstrap?.license.daysLeft
                          ? String(bootstrap.license.daysLeft)
                          : bootstrap?.license.graceDaysLeft
                            ? `${bootstrap.license.graceDaysLeft} (سماح)`
                            : bootstrap?.license.daysLeft == null
                              ? '—'
                              : '0'
                      }
                    />
                    <Banner tone="info">لتجديد الترخيص أو تغييره استخدم شاشة التفعيل عند تشغيل البرنامج.</Banner>
                  </Section>
                  <Section title="الأمان">
                    <SwitchRow label="تأكيد العمليات الحساسة" checked={bool(draft['system.confirmSensitive'], true)} onChange={(v) => set('system.confirmSensitive', v)} />
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[12px] text-ink-body">تسجيل العمليات</span>
                      <Chip size="sm" color="success">مفعّل دائمًا</Chip>
                    </div>
                    <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
                      قاعدة البيانات مشفّرة بـ SQLCipher. كلمات المرور محفوظة بـ Argon2id. لا توجد اتصالات شبكة أثناء التشغيل.
                    </div>
                    <Button variant="secondary" onClick={() => navigate('system')}>فتح معلومات النظام</Button>
                  </Section>
                </div>
              )}

              {tab === 'ui' && (
                <div className="grid grid-cols-2 gap-3">
                  <Section title="المظهر">
                    <Select
                      label="نمط النظام"
                      value={str(draft['theme.mode'], 'light')}
                      onChange={(e) => set('theme.mode', e.target.value)}
                      options={[
                        { value: 'light', label: 'فاتح' },
                        { value: 'dark', label: 'داكن' },
                      ]}
                    />
                    <div className="flex items-end gap-3">
                      <div className="flex-1">
                        <div className="text-[11px] font-semibold text-ink-body">حجم الخط</div>
                        <input type="range" min={85} max={125} step={5} value={num(draft['theme.fontScale'], 100)} onChange={(e) => set('theme.fontScale', Number(e.target.value))} className="mt-2 w-full accent-[var(--color-primary-600)]" />
                      </div>
                      <span className="num text-xs font-bold text-ink-strong">{num(draft['theme.fontScale'], 100)}%</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <ColorField label="الأساسي" value={str(draft['theme.primary'], '#2563EB')} onChange={(v) => set('theme.primary', v)} />
                      <ColorField label="الثانوي" value={str(draft['theme.secondary'], '#10B981')} onChange={(v) => set('theme.secondary', v)} />
                    </div>
                  </Section>
                  <Section title="الحركة والكيباد">
                    <SwitchRow label="تقليل الحركة" checked={bool(draft['theme.reduceMotion'])} onChange={(v) => set('theme.reduceMotion', v)} />
                    <SwitchRow label="طي القائمة الجانبية" checked={bool(draft['ui.sidebarCollapsed'])} onChange={(v) => set('ui.sidebarCollapsed', v)} />
                    <Select
                      label="ترتيب الكيباد"
                      value={str(draft['theme.keypadOrder'], 'calc')}
                      onChange={(e) => set('theme.keypadOrder', e.target.value)}
                      options={[
                        { value: 'calc', label: 'آلة حاسبة (7 8 9)' },
                        { value: 'asc', label: 'تصاعدي (1 2 3)' },
                      ]}
                    />
                  </Section>
                </div>
              )}

              <Section title="تطبيق التغييرات">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-ink-muted">آخر تغيير في الإعدادات</div>
                    <div className="text-[11px] font-semibold text-ink-strong" data-testid="settings-last-change">
                      {lastChange
                        ? `${settingActionLabel(lastChange.action)} — ${describeChange(lastChange)} — ${lastChange.user_name ?? 'غير معروف'} — ${formatDateTime(lastChange.at)}`
                        : 'لا توجد تغييرات مسجلة بعد'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void exportSettings()}
                      loading={exportBusy}
                      disabled={!canManage}
                      data-testid="settings-export"
                    >
                      تصدير الإعدادات
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setImportOpen(true)}
                      disabled={!canManage}
                      data-testid="settings-import"
                    >
                      استيراد الإعدادات
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setChangeLogOpen(true)}
                      disabled={!canManage}
                      data-testid="settings-changelog"
                    >
                      عرض سجل التغييرات
                    </Button>
                  </div>
                </div>
              </Section>

              <div className="flex items-center justify-between rounded-control border border-line bg-surface px-4 py-2.5">
                <span className="text-[11px] text-ink-muted">
                  {changedKeys.length > 0 ? `${changedKeys.length} تغيير بانتظار الحفظ` : 'جميع التغييرات مطبقة'}
                </span>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={cancel} disabled={changedKeys.length === 0}>إلغاء</Button>
                  <Button icon={<Save size={15} />} onClick={() => void save()} loading={saving} disabled={!canManage || changedKeys.length === 0}>حفظ الإعدادات</Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <Popup
        open={specialOpen}
        onClose={() => setSpecialOpen(false)}
        title="إضافة يوم خاص"
        confirmLabel="إضافة الحصة"
        onConfirm={() => void addSpecialSession()}
        loading={groupsBusy}
        confirmDisabled={!specialGroupId}
        width={500}
      >
        <div className="flex flex-col gap-3">
          <Select
            data-testid="special-group"
            label="المجموعة"
            value={specialGroupId}
            onChange={(e) => setSpecialGroupId(e.target.value)}
            options={(groups ?? []).filter((g) => g.status === 'active').map((g) => ({ value: g.id, label: g.name }))}
            placeholder="اختر المجموعة"
          />
          <Input data-testid="special-date" label="التاريخ" type="date" value={specialDate} onChange={(e) => setSpecialDate(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input data-testid="special-start" label="وقت البداية (اختياري)" type="time" value={specialStart} onChange={(e) => setSpecialStart(e.target.value)} />
            <Input data-testid="special-end" label="وقت النهاية (اختياري)" type="time" value={specialEnd} onChange={(e) => setSpecialEnd(e.target.value)} />
          </div>
          <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
            إن تركت الوقتين فارغين تُستخدم أوقات المجموعة الأساسية.
          </div>
        </div>
      </Popup>

      <Popup
        open={cancelDayOpen}
        onClose={() => setCancelDayOpen(false)}
        title="إلغاء يوم"
        confirmLabel="إلغاء حصص اليوم"
        danger
        onConfirm={() => void cancelDay()}
        loading={groupsBusy}
        confirmDisabled={cancelReason.trim().length < 3}
        width={500}
      >
        <div className="flex flex-col gap-3">
          <Input data-testid="cancel-day-date" label="التاريخ" type="date" value={cancelDate} onChange={(e) => setCancelDate(e.target.value)} />
          <Input data-testid="cancel-day-reason" label="سبب الإلغاء *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="مثال: عطلة رسمية" />
          <div className="rounded-[9px] bg-warning-bg px-3 py-2 text-[11px] leading-5 text-warning">
            تُلغى الحصص القادمة فقط. الحصص التي بدأت أو سُجّل فيها حضور لا تتغير.
          </div>
        </div>
      </Popup>

      <SidePanel
        open={userPanel != null}
        onClose={() => setUserPanel(null)}
        width={520}
        title={userPanel === 'create' ? 'إضافة مستخدم' : 'تعديل مستخدم'}
        subtitle="الصلاحيات تُطبَّق في العملية الرئيسية وليست مجرد إخفاء أزرار"
        footer={
          <div className="flex gap-2">
            <Button fullWidth onClick={() => void saveUser()} loading={busy}>{userPanel === 'create' ? 'إنشاء المستخدم' : 'حفظ التعديلات'}</Button>
            <Button variant="secondary" onClick={() => setUserPanel(null)}>إلغاء</Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          {userPanel === 'create' && (
            <>
              <Input label="اسم المستخدم *" value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} dir="ltr" className="text-left" placeholder="secretary1" />
              <Input label="الاسم المعروض *" value={userForm.displayName} onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })} placeholder="مثال: أحمد سامي" />
              <Select
                label="الدور *"
                value={userForm.role}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value as 'admin' | 'secretary' })}
                options={[
                  { value: 'secretary', label: 'سكرتير' },
                  { value: 'admin', label: 'مدير' },
                ]}
              />
              {userForm.role === 'secretary' ? (
                <div className="grid grid-cols-2 gap-3">
                  <Input label="رمز الدخول (4-6 أرقام) *" value={userForm.pin} onChange={(e) => setUserForm({ ...userForm, pin: e.target.value.replace(/\D/g, '').slice(0, 6) })} dir="ltr" className="text-center" />
                  <Input label="عدد الأرقام" type="number" min={4} max={6} value={String(userForm.pinLength)} onChange={(e) => setUserForm({ ...userForm, pinLength: Number(e.target.value) })} className="num" />
                </div>
              ) : (
                <Input label="كلمة المرور (6 أحرف على الأقل) *" type="password" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} />
              )}
            </>
          )}
          {userPanel === 'edit' && editingUser && (
            <>
              <Input label="الاسم المعروض *" value={userForm.displayName} onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })} />
              <div className="rounded-[9px] bg-neutral-bg px-3 py-2 text-[11px] text-ink-muted">
                اسم المستخدم: <b className="text-ink-strong">{editingUser.username}</b> · الدور: <b className="text-ink-strong">{editingUser.role === 'admin' ? 'مدير' : 'سكرتير'}</b>
              </div>
            </>
          )}

          {editingUser?.role !== 'admin' && userForm.role !== 'admin' && (
            <div className="flex flex-col gap-3">
              <div className="text-xs font-bold text-ink-strong">مصفوفة الصلاحيات</div>
              <PermissionGroup title="الصفحات" rows={matrix.filter((m) => PAGE_KEYS.includes(m.key))} onToggle={(key, allowed) => setMatrix((rows) => rows.map((r) => (r.key === key ? { ...r, allowed } : r)))} />
              <PermissionGroup title="العمليات" rows={matrix.filter((m) => ACTION_KEYS.includes(m.key))} onToggle={(key, allowed) => setMatrix((rows) => rows.map((r) => (r.key === key ? { ...r, allowed } : r)))} />
            </div>
          )}

          {userError && <Banner tone="danger">{userError}</Banner>}
        </div>
      </SidePanel>

      <Popup open={pinTarget != null} onClose={() => setPinTarget(null)} title="تعيين رمز دخول" confirmLabel="تعيين" onConfirm={() => void resetPin()} loading={busy}>
        <div className="flex flex-col gap-3">
          <div className="text-xs text-ink-muted">المستخدم: <b className="text-ink-strong">{pinTarget?.displayName}</b></div>
          <Input label="رمز الدخول الجديد" value={pinValue} onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 6))} dir="ltr" className="text-center" autoFocus />
        </div>
      </Popup>

      <Popup open={passwordTarget != null} onClose={() => setPasswordTarget(null)} title="تعيين كلمة مرور" confirmLabel="تعيين" onConfirm={() => void resetPassword()} loading={busy}>
        <div className="flex flex-col gap-3">
          <div className="text-xs text-ink-muted">المستخدم: <b className="text-ink-strong">{passwordTarget?.displayName}</b></div>
          <Input label="كلمة المرور الجديدة" type="password" value={passwordValue} onChange={(e) => setPasswordValue(e.target.value)} autoFocus />
        </div>
      </Popup>

      <SettingsImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(changed) => void applyImportedSettings(changed)}
      />

      <SettingsChangeLogPopup open={changeLogOpen} onClose={() => setChangeLogOpen(false)} />

      <Popup open={resetOpen} onClose={() => setResetOpen(false)} title="إعادة ضبط الإعدادات" confirmLabel="إعادة الضبط" danger onConfirm={() => void resetSettings()} loading={busy}>
        <Banner tone="danger">سيتم إرجاع جميع الإعدادات إلى القيم الافتراضية. البيانات التشغيلية (الطلاب، الحضور، المدفوعات) لن تتأثر. لا يمكن التراجع.</Banner>
      </Popup>

      <Popup
        open={codeAction != null}
        onClose={() => setCodeAction(null)}
        title={codeAction === 'renumber' ? 'إعادة ترقيم الطلاب الحاليين' : 'بدء الترقيم من الرقم المحدد'}
        confirmLabel={codeAction === 'renumber' ? 'إعادة الترقيم الآن' : 'بدء الترقيم'}
        danger={codeAction === 'renumber'}
        onConfirm={() => void (codeAction === 'renumber' ? renumberCodes() : applyCodeSequence())}
        loading={codeBusy}
        width={500}
      >
        <div className="flex flex-col gap-2 text-xs leading-6 text-ink-body">
          {codeAction === 'renumber' ? (
            <>
              <Banner tone="danger">
                سيُعاد ترقيم كل الطلاب الحاليين داخل كل صف بالتسلسل بدءًا من {String(num(draft['students.codeStart'], 1001))}.
                تُحدَّث أكواد الطلاب والأرشيف. لا يمكن التراجع إلا من نسخة احتياطية.
              </Banner>
              <p>العملية تُسجَّل في سجل العمليات، ولا تغيّر أي بيانات أخرى (الحضور، المدفوعات، الدرجات).</p>
            </>
          ) : (
            <>
              <p>
                سيبدأ كود الطلاب الجدد في كل صف من <b className="num">{String(num(draft['students.codeStart'], 1001))}</b> مع تخطي أي كود
                مستخدم في نفس الصف، ويعود كود الطالب المحذوف متاحًا لأول طالب جديد في صفه. أكواد الطلاب الحاليين لن تتغير.
              </p>
              <p>استخدم «إعادة ترقيم الطلاب الحاليين» فقط إذا أردت نقلهم إلى النمط الجديد أيضًا.</p>
            </>
          )}
        </div>
      </Popup>

      <Popup
        open={resetDataOpen}
        onClose={() => setResetDataOpen(false)}
        title="تصفير بيانات التشغيل"
        confirmLabel="تصفير البيانات نهائيًا"
        danger
        onConfirm={() => void confirmResetData()}
        loading={resetBusy}
        confirmDisabled={resetPhrase.trim() !== 'تصفير البيانات' || resetDataPassword.length === 0}
        width={540}
      >
        <div className="flex flex-col gap-3">
          <Banner tone="danger">
            سيتم حذف الطلاب والمجموعات والحضور والمدفوعات والمصروفات والمذكرات والامتحانات نهائيًا. تُنشأ نسخة أمان تلقائيًا قبل الحذف،
            وتبقى حسابات المستخدمين والإعدادات والصلاحيات والتصنيفات.
          </Banner>
          <Input
            label="كلمة مرور الأدمن *"
            type="password"
            value={resetDataPassword}
            onChange={(e) => setResetDataPassword(e.target.value)}
            autoFocus
          />
          <Input
            label="اكتب عبارة التأكيد: تصفير البيانات *"
            value={resetPhrase}
            onChange={(e) => setResetPhrase(e.target.value)}
            placeholder="تصفير البيانات"
          />
        </div>
      </Popup>

      <Popup
        open={restoreTarget != null}
        onClose={() => setRestoreTarget(null)}
        title="استعادة نسخة احتياطية"
        confirmLabel="استعادة وإعادة التشغيل"
        danger
        onConfirm={() => void confirmRestore()}
        loading={restoreBusy}
        confirmDisabled={restorePassword.length === 0 || (restoreTarget != null && !restoreTarget.valid && restoreRecoveryKey.trim().length === 0)}
        width={560}
      >
        <div className="flex flex-col gap-3">
          <Banner tone="warning">
            ستُستبدل البيانات الحالية بمحتوى النسخة بعد إعادة التشغيل. تُنشأ نسخة أمان من البيانات الحالية أولًا.
          </Banner>
          {restoreTarget && (
            <div className="rounded-[9px] border border-line bg-neutral-bg/40 px-3 py-2 text-[11px] leading-6 text-ink-body">
              <div className="font-bold text-ink-strong">{restoreTarget.fileName}</div>
              <div className="num">{formatDateTime(restoreTarget.at)} · {(restoreTarget.size / 1024 / 1024).toFixed(1)} MB</div>
              {restoreTarget.valid ? (
                <div>
                  الطلاب: <b className="num">{restoreTarget.counts.students}</b> · الحصص: <b className="num">{restoreTarget.counts.sessions}</b> · المدفوعات:{' '}
                  <b className="num">{restoreTarget.counts.payments}</b> · المصروفات: <b className="num">{restoreTarget.counts.expenses}</b>
                </div>
              ) : (
                <div className="font-semibold text-danger">
                  {restoreTarget.error === 'NO_RECOVERY_FILE'
                    ? 'هذه النسخة لا تحتوي ملف مفتاح الاستعادة — لا يمكن فتحها على جهاز آخر.'
                    : 'هذه النسخة من تثبيت آخر. أدخل مفتاح الاستعادة الذي ظهر عند أول تشغيل لذلك الجهاز.'}
                </div>
              )}
              <div className="text-[10px] text-ink-muted">
                الفحص: {restoreTarget.integrityOk ? 'سليمة' : 'غير سليمة'} · إصدار المخطط: <span className="num">{restoreTarget.schemaVersion ?? '—'}</span>
              </div>
            </div>
          )}
          {restoreTarget && !restoreTarget.valid && restoreTarget.recoveryAvailable && (
            <Input
              label="مفتاح الاستعادة *"
              value={restoreRecoveryKey}
              onChange={(e) => setRestoreRecoveryKey(e.target.value)}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XX"
              className="font-mono"
              autoFocus
            />
          )}
          <Input
            label="كلمة مرور الأدمن *"
            type="password"
            value={restorePassword}
            onChange={(e) => setRestorePassword(e.target.value)}
            autoFocus={restoreTarget?.valid ?? true}
          />
        </div>
      </Popup>
    </>
  );
}

function Section({ title, children, tone = 'default' }: { title: string; children: React.ReactNode; tone?: 'default' | 'danger' }) {
  return (
    <Card className={`p-4 ${tone === 'danger' ? 'border-danger-border' : ''}`}>
      <h3 className={`mb-3 text-sm font-bold ${tone === 'danger' ? 'text-danger' : 'text-ink-strong'}`}>{title}</h3>
      <div className="flex flex-col gap-3">{children}</div>
    </Card>
  );
}

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[12px] text-ink-body">{label}</span>
      <Switch checked={checked} onChange={onChange} ariaLabel={label} />
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-semibold text-ink-body">{label}</div>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-line bg-surface p-0.5" aria-label={label} />
        <Input value={value} onChange={(e) => onChange(e.target.value)} dir="ltr" className="text-left" />
      </div>
    </div>
  );
}

function DangerRow({ label, description, actionLabel, onClick }: { label: string; description: string; actionLabel: string; onClick: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[9px] border border-danger-border bg-danger-bg/30 px-3 py-2">
      <div>
        <div className="text-[12px] font-bold text-danger">{label}</div>
        <div className="text-[10px] text-ink-muted">{description}</div>
      </div>
      <Button variant="danger" size="sm" onClick={onClick}>{actionLabel}</Button>
    </div>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-line/50 py-1.5 text-[11px] last:border-0">
      <span className="text-ink-muted">{label}</span>
      <span className="num font-semibold text-ink-strong">{value}</span>
    </div>
  );
}

function PermissionGroup({ title, rows, onToggle }: { title: string; rows: MatrixRow[]; onToggle: (key: PermissionKey, allowed: boolean) => void }) {
  return (
    <div>
      <div className="mb-1.5 text-[10px] font-bold text-ink-muted">{title}</div>
      <div className="grid grid-cols-2 gap-1.5">
        {rows.map((row) => (
          <div key={row.key} className={`flex items-center justify-between rounded-[7px] border px-2 py-1.5 ${row.adminOnly ? 'border-line bg-neutral-bg/50 opacity-60' : 'border-line'}`}>
            <span className="text-[10px] text-ink-body">{PERMISSION_LABELS[row.key]}</span>
            {row.adminOnly ? (
              <span className="text-[8px] text-ink-faint">أدمن فقط</span>
            ) : (
              <Checkbox checked={row.allowed} onChange={(v) => onToggle(row.key, v)} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
