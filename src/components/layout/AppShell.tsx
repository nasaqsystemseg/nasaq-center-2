import { useEffect, useState } from 'react';
import { Sidebar } from './Sidebar';
import { GlobalSearch } from './GlobalSearch';
import { useAppStore } from '@/store/app';
import { useSettingBool } from '@/lib/settings';
import { DashboardScreen } from '@/screens/DashboardScreen';
import { StudentsScreen } from '@/screens/StudentsScreen';
import { GroupsScreen } from '@/screens/GroupsScreen';
import { AttendanceScreen } from '@/screens/AttendanceScreen';
import { CollectionScreen } from '@/screens/CollectionScreen';
import { PaymentsLogScreen } from '@/screens/PaymentsLogScreen';
import { ExpensesScreen } from '@/screens/ExpensesScreen';
import { HandoutsScreen } from '@/screens/HandoutsScreen';
import { ExamsScreen } from '@/screens/ExamsScreen';
import { ArchiveScreen } from '@/screens/ArchiveScreen';
import { BarcodeScreen } from '@/screens/BarcodeScreen';
import { PerformanceScreen } from '@/screens/PerformanceScreen';
import { ReportsScreen } from '@/screens/ReportsScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { SystemScreen } from '@/screens/SystemScreen';
import { AlertsScreen } from '@/screens/AlertsScreen';
import { GalleryScreen } from '@/screens/GalleryScreen';
import { NoPermission } from '@/components/ui/feedback';
import { AdminPasswordPopup } from '@/components/ui/admin-password-popup';
import { PAGE_PERMISSIONS } from '@shared/permissions';

function CurrentScreen() {
  const route = useAppStore((s) => s.route);
  const permissions = useAppStore((s) => s.bootstrap?.permissions ?? []);
  const required = PAGE_PERMISSIONS[route as keyof typeof PAGE_PERMISSIONS];
  if (required && !permissions.includes(required)) return <NoPermission />;

  switch (route) {
    case 'dashboard':
      return <DashboardScreen />;
    case 'students':
      return <StudentsScreen />;
    case 'groups':
      return <GroupsScreen />;
    case 'attendance':
      return <AttendanceScreen />;
    case 'collection':
      return <CollectionScreen />;
    case 'payments':
      return <PaymentsLogScreen />;
    case 'expenses':
      return <ExpensesScreen />;
    case 'handouts':
      return <HandoutsScreen />;
    case 'exams':
      return <ExamsScreen />;
    case 'archive':
      return <ArchiveScreen />;
    case 'barcode':
      return <BarcodeScreen />;
    case 'performance':
      return <PerformanceScreen />;
    case 'reports':
      return <ReportsScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'system':
      return <SystemScreen />;
    case 'alerts':
      return <AlertsScreen />;
    case 'gallery':
      return <GalleryScreen />;
    default:
      return <DashboardScreen />;
  }
}

export function AppShell() {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const navigate = useAppStore((s) => s.navigate);
  const setGlobalSearchOpen = useAppStore((s) => s.setGlobalSearchOpen);
  const [collapsed, setCollapsed] = useState(Boolean(bootstrap?.settings['ui.sidebarCollapsed']));
  const reduceMotion = useSettingBool('theme.reduceMotion', false);
  const license = bootstrap?.license;

  // Layout constants are exposed as CSS variables so a SidePanel can reserve
  // its own width without every screen having to coordinate with the shell.
  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-w', collapsed ? '72px' : '200px');
  }, [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        navigate('attendance');
      } else if (e.key === 'F3') {
        e.preventDefault();
        navigate('collection');
      } else if (e.key === 'F4') {
        e.preventDefault();
        navigate('students');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen(true);
      } else if (e.key === 'Escape') {
        setGlobalSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, setGlobalSearchOpen]);

  return (
    <div className={`fixed inset-x-0 bottom-0 top-titlebar bg-app ${reduceMotion ? 'reduce-motion' : ''}`}>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <main
        className="h-full overflow-y-auto transition-[margin] duration-200"
        style={{ marginInlineStart: 'max(var(--sidebar-w, 200px), var(--panel-w, 0px))' }}
      >
        <div className="mx-auto w-full max-w-[1420px] px-6 py-5">
          {license && (license.status === 'grace' || license.readOnly) && (
            <div className="mb-3 flex items-center justify-between rounded-[10px] border border-warning-border bg-warning-bg px-4 py-2.5 text-xs font-semibold text-warning">
              <span>
                {license.status === 'grace'
                  ? `انتهى الترخيص — يعمل البرنامج بوضع القراءة فقط بعد ${license.graceEndsAt?.slice(0, 10) ?? 'فترة السماح'}`
                  : 'البرنامج في وضع القراءة فقط — العمليات الجديدة معطلة حتى تجديد الترخيص'}
              </span>
              <button type="button" className="rounded-md border border-warning-border bg-surface px-2 py-1 text-[11px]" onClick={() => navigate('settings', 'license')}>
                تجديد الترخيص
              </button>
            </div>
          )}
          <CurrentScreen />
        </div>
      </main>
      <GlobalSearch />
      <AdminPasswordPopup />
    </div>
  );
}
