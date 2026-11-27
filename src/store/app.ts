import { create } from 'zustand';

export interface BootstrapSettings {
  [key: string]: unknown;
}

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: 'admin' | 'secretary';
}

export interface Bootstrap {
  version: string;
  auth: {
    needsSetup: boolean;
    authenticated: boolean;
    locked: boolean;
    user: AuthUser | null;
    lockoutUntil: string | null;
    lockoutSeconds: number;
    pinLengths?: number[];
  };
  license: {
    status: 'not_activated' | 'active' | 'grace' | 'expired' | 'invalid';
    failure?: string;
    deviceId: string;
    deviceIdFormatted: string;
    activatedAt: string | null;
    issuedAt?: string;
    expiresAt?: string;
    graceEndsAt?: string;
    daysLeft?: number;
    graceDaysLeft?: number;
    readOnly: boolean;
  };
  settings: BootstrapSettings;
  /** Data URL of the uploaded center logo, resolved in main from the profile folder. */
  logoDataUrl?: string | null;
  permissions: string[];
  deviceId: string;
  needsSetup: boolean;
  user: AuthUser | null;
  recoveryKey?: string | null;
}

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

export interface AdminPrompt {
  title: string;
  description: string;
}

export type RouteName =
  | 'dashboard'
  | 'students'
  | 'groups'
  | 'attendance'
  | 'collection'
  | 'payments'
  | 'expenses'
  | 'handouts'
  | 'exams'
  | 'archive'
  | 'barcode'
  | 'performance'
  | 'reports'
  | 'settings'
  | 'system'
  | 'alerts'
  | 'gallery';

interface AppState {
  bootstrap: Bootstrap | null;
  setBootstrap: (b: Bootstrap) => void;
  route: RouteName;
  routeParam: string | null;
  navigate: (route: RouteName, param?: string) => void;
  toasts: ToastItem[];
  toast: (kind: ToastItem['kind'], message: string) => void;
  dismissToast: (id: number) => void;
  globalSearchOpen: boolean;
  setGlobalSearchOpen: (open: boolean) => void;
  /** Bumped after a write (when instantRefresh is ON) or by a manual refresh. */
  dataVersion: number;
  bumpData: () => void;
  /** One-off admin password prompt (late-payment block, after-hours unlock). */
  adminPrompt: AdminPrompt | null;
  askAdminPassword: (title: string, description: string) => Promise<string | null>;
  resolveAdminPrompt: (password: string | null) => void;
}

let adminPromptResolver: ((value: string | null) => void) | null = null;

function parseHash(): { route: RouteName; param: string | null } {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [route, param] = raw.split('/');
  const known: RouteName[] = [
    'dashboard',
    'students',
    'groups',
    'attendance',
    'collection',
    'payments',
    'expenses',
    'handouts',
    'exams',
    'archive',
    'barcode',
    'performance',
    'reports',
    'settings',
    'system',
    'alerts',
    'gallery',
  ];
  return {
    route: (known.includes(route as RouteName) ? route : 'dashboard') as RouteName,
    param: param ?? null,
  };
}

let toastId = 0;

export const useAppStore = create<AppState>((set, get) => ({
  bootstrap: null,
  setBootstrap: (bootstrap) => set({ bootstrap }),
  route: parseHash().route,
  routeParam: parseHash().param,
  navigate: (route, param) => {
    window.location.hash = `#/${route}${param ? `/${param}` : ''}`;
    set({ route, routeParam: param ?? null });
  },
  toasts: [],
  toast: (kind, message) => {
    const id = ++toastId;
    set({ toasts: [...get().toasts, { id, kind, message }] });
    window.setTimeout(() => get().dismissToast(id), 3000);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  globalSearchOpen: false,
  setGlobalSearchOpen: (globalSearchOpen) => set({ globalSearchOpen }),
  dataVersion: 0,
  bumpData: () => set({ dataVersion: get().dataVersion + 1 }),
  adminPrompt: null,
  askAdminPassword: (title, description) =>
    new Promise<string | null>((resolve) => {
      adminPromptResolver = resolve;
      set({ adminPrompt: { title, description } });
    }),
  resolveAdminPrompt: (password) => {
    set({ adminPrompt: null });
    adminPromptResolver?.(password);
    adminPromptResolver = null;
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    const parsed = parseHash();
    useAppStore.setState({ route: parsed.route, routeParam: parsed.param });
  });
}

export function hasPerm(permission: string): boolean {
  return useAppStore.getState().bootstrap?.permissions.includes(permission) ?? false;
}

export function usePerm(permission: string): boolean {
  return useAppStore((s) => s.bootstrap?.permissions.includes(permission) ?? false);
}
