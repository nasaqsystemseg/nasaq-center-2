import { ChevronsLeft, ChevronsRight, LogOut } from 'lucide-react';
import { useAppStore } from '@/store/app';
import { invoke } from '@/services/api';
import { NAV_GROUPS } from '@/lib/nav';
import { Logo } from '@/components/ui/logo';

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const route = useAppStore((s) => s.route);
  const navigate = useAppStore((s) => s.navigate);

  const can = (permission: string) => bootstrap?.permissions.includes(permission) ?? false;

  return (
    <aside
      className={`fixed bottom-0 top-titlebar start-0 z-30 flex flex-col border-e border-line/80 bg-surface transition-[width] duration-200 ${
        collapsed ? 'w-sidebarcol' : 'w-sidebar'
      }`}
    >
      <div className="flex h-[86px] shrink-0 items-center justify-center border-b border-line/50">
        {collapsed ? <Logo variant="compact" /> : <Logo variant="full" className="h-[70px] w-[150px]" />}
      </div>

      <nav className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-2.5 py-3">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((item) => can(item.permission));
          if (items.length === 0) return null;
          return (
            <div key={group.title} className="mb-3">
              {!collapsed && <div className="px-2 pb-1.5 pt-2 text-[10px] font-bold tracking-wide text-ink-faint">{group.title}</div>}
              <div className="flex flex-col gap-0.5">
                {items.map((item) => {
                  const active = route === item.route;
                  return (
                    <button
                      key={item.route}
                      type="button"
                      title={collapsed ? item.label : undefined}
                      onClick={() => navigate(item.route)}
                      className={`group relative flex h-[42px] items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-semibold transition-all ${
                        active
                          ? 'bg-gradient-to-l from-primary-700 to-primary-600 text-white shadow-[0_4px_10px_rgba(37,99,235,0.25)]'
                          : 'text-ink-body hover:bg-primary-50 hover:text-primary-700'
                      } ${collapsed ? 'justify-center px-0' : ''}`}
                    >
                      <span className={active ? 'text-white' : 'text-ink-muted group-hover:text-primary-700'}>{item.icon}</span>
                      {!collapsed && <span className="flex-1 text-right">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-line/60 p-2.5">
        {!collapsed && (
          <div className="mb-2 flex items-center gap-2 rounded-[10px] bg-app px-2.5 py-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-50 text-xs font-bold text-primary-700">
              {(bootstrap?.user?.displayName ?? 'م')[0]}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-bold text-ink-strong">{bootstrap?.user?.displayName}</div>
              <div className="text-[10px] text-ink-muted">{bootstrap?.user?.role === 'admin' ? 'مدير النظام' : 'سكرتير'}</div>
            </div>
          </div>
        )}
        <div className={`flex gap-1 ${collapsed ? 'flex-col' : ''}`}>
          <button
            type="button"
            onClick={() => void invoke('auth.logout').catch(() => undefined)}
            className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[9px] border border-danger-border bg-danger-bg text-[12px] font-bold text-danger transition-colors hover:brightness-95 ${
              collapsed ? 'w-full' : ''
            }`}
          >
            <LogOut size={15} />
            {!collapsed && 'تسجيل خروج'}
          </button>
          <button
            type="button"
            aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
            onClick={onToggle}
            className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-line text-ink-muted hover:bg-neutral-bg"
          >
            {collapsed ? <ChevronsLeft size={16} /> : <ChevronsRight size={16} />}
          </button>
        </div>
      </div>
    </aside>
  );
}
