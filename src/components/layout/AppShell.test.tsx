// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useAppStore, type Bootstrap } from '@/store/app';

vi.mock('./Sidebar', () => ({ Sidebar: () => null }));
vi.mock('./GlobalSearch', () => ({ GlobalSearch: () => null }));
vi.mock('@/components/ui/admin-password-popup', () => ({ AdminPasswordPopup: () => null }));
vi.mock('@/screens/DashboardScreen', () => ({ DashboardScreen: () => <div>dashboard</div> }));
vi.mock('@/screens/StudentsScreen', () => ({ StudentsScreen: () => null }));
vi.mock('@/screens/GroupsScreen', () => ({ GroupsScreen: () => null }));
vi.mock('@/screens/AttendanceScreen', () => ({ AttendanceScreen: () => null }));
vi.mock('@/screens/CollectionScreen', () => ({ CollectionScreen: () => null }));
vi.mock('@/screens/PaymentsLogScreen', () => ({ PaymentsLogScreen: () => null }));
vi.mock('@/screens/ExpensesScreen', () => ({ ExpensesScreen: () => null }));
vi.mock('@/screens/HandoutsScreen', () => ({ HandoutsScreen: () => null }));
vi.mock('@/screens/ExamsScreen', () => ({ ExamsScreen: () => null }));
vi.mock('@/screens/ArchiveScreen', () => ({ ArchiveScreen: () => null }));
vi.mock('@/screens/BarcodeScreen', () => ({ BarcodeScreen: () => null }));
vi.mock('@/screens/PerformanceScreen', () => ({ PerformanceScreen: () => null }));
vi.mock('@/screens/ReportsScreen', () => ({ ReportsScreen: () => null }));
vi.mock('@/screens/SettingsScreen', () => ({ SettingsScreen: () => null }));
vi.mock('@/screens/SystemScreen', () => ({ SystemScreen: () => null }));
vi.mock('@/screens/AlertsScreen', () => ({ AlertsScreen: () => null }));
vi.mock('@/screens/GalleryScreen', () => ({ GalleryScreen: () => null }));

const { AppShell } = await import('./AppShell');

function seed(settings: Record<string, unknown>): void {
  useAppStore.setState({
    bootstrap: { settings, permissions: [] } as unknown as Bootstrap,
    route: 'dashboard',
  });
}

afterEach(cleanup);

describe('AppShell — theme.reduceMotion', () => {
  it('adds the reduce-motion class when the switch is ON', () => {
    seed({ 'theme.reduceMotion': true });
    const { container } = render(<AppShell />);
    expect(container.firstElementChild?.className).toContain('reduce-motion');
  });

  it('omits the class when the switch is OFF', () => {
    seed({ 'theme.reduceMotion': false });
    const { container } = render(<AppShell />);
    expect(container.firstElementChild?.className).not.toContain('reduce-motion');
  });
});
