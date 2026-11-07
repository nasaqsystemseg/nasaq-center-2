import type { ReactNode } from 'react';
import {
  Archive,
  Bell,
  BookMarked,
  Barcode,
  CalendarCheck,
  ClipboardList,
  CreditCard,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  MonitorCog,
  ReceiptText,
  Settings,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { RouteName } from '@/store/app';

export interface NavItem {
  route: RouteName;
  label: string;
  icon: ReactNode;
  permission: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'التشغيل اليومي',
    items: [
      { route: 'dashboard', label: 'الرئيسية', icon: <LayoutDashboard size={19} />, permission: 'page.dashboard' },
      { route: 'attendance', label: 'الحضور', icon: <CalendarCheck size={19} />, permission: 'page.attendance' },
      { route: 'groups', label: 'المجموعات', icon: <GraduationCap size={19} />, permission: 'page.groups' },
      { route: 'collection', label: 'التحصيل', icon: <Wallet size={19} />, permission: 'page.collection' },
      { route: 'payments', label: 'المدفوعات', icon: <ReceiptText size={19} />, permission: 'page.payments_log' },
    ],
  },
  {
    title: 'الإدارة',
    items: [
      { route: 'students', label: 'الطلاب', icon: <Users size={19} />, permission: 'page.students' },
      { route: 'expenses', label: 'المصروفات', icon: <CreditCard size={19} />, permission: 'page.expenses' },
      { route: 'handouts', label: 'المذكرات', icon: <BookMarked size={19} />, permission: 'page.handouts' },
      { route: 'exams', label: 'الامتحانات', icon: <ClipboardList size={19} />, permission: 'page.exams' },
      { route: 'archive', label: 'الأرشيف', icon: <Archive size={19} />, permission: 'page.archive' },
      { route: 'barcode', label: 'الباركود', icon: <Barcode size={19} />, permission: 'page.barcode' },
    ],
  },
  {
    title: 'التحليل',
    items: [
      { route: 'performance', label: 'الأداء', icon: <TrendingUp size={19} />, permission: 'page.performance' },
      { route: 'reports', label: 'التقارير', icon: <FileBarChart size={19} />, permission: 'page.reports' },
      { route: 'alerts', label: 'التنبيهات', icon: <Bell size={19} />, permission: 'page.dashboard' },
    ],
  },
  {
    title: 'النظام',
    items: [
      { route: 'settings', label: 'الإعدادات', icon: <Settings size={19} />, permission: 'page.settings' },
      { route: 'system', label: 'معلومات النظام', icon: <MonitorCog size={19} />, permission: 'page.system' },
    ],
  },
];

export const ROUTE_TITLES: Record<RouteName, { title: string; subtitle: string }> = {
  dashboard: { title: 'الرئيسية', subtitle: 'نظرة سريعة على يوم العمل' },
  students: { title: 'الطلاب', subtitle: 'بيانات الطلاب والاشتراكات والحضور' },
  groups: { title: 'المجموعات', subtitle: 'حصص اليوم وتوزيع المجموعات' },
  attendance: { title: 'الحضور', subtitle: 'تسجيل الحضور بالكود أو الباركود' },
  collection: { title: 'التحصيل', subtitle: 'تحصيل الاشتراكات والمستحقات' },
  payments: { title: 'المدفوعات', subtitle: 'سجل عمليات الدفع والإلغاء' },
  expenses: { title: 'المصروفات', subtitle: 'مصروفات السنتر وتصنيفاتها' },
  handouts: { title: 'المذكرات', subtitle: 'حجز وتسليم المذكرات والملازم' },
  exams: { title: 'الامتحانات', subtitle: 'الدرجات والتحليل والنتائج' },
  archive: { title: 'الأرشيف', subtitle: 'سجل الأيام والحصص السابقة' },
  barcode: { title: 'الباركود', subtitle: 'طباعة كروت الطلاب' },
  performance: { title: 'الأداء', subtitle: 'مؤشرات الأداء وتحليل المجموعات' },
  reports: { title: 'التقارير', subtitle: 'التقارير الشهرية والتحليل المالي' },
  settings: { title: 'الإعدادات', subtitle: 'إعدادات السنتر والنظام' },
  system: { title: 'معلومات النظام', subtitle: 'حالة الجهاز وقاعدة البيانات' },
  alerts: { title: 'التنبيهات', subtitle: 'كل ما يحتاج متابعة' },
  gallery: { title: 'معرض المكونات', subtitle: 'مرجع التصميم (وضع التطوير)' },
};

export const QUICK_SHORTCUTS: { keys: string; label: string }[] = [
  { keys: 'F2', label: 'الحضور' },
  { keys: 'F3', label: 'التحصيل' },
  { keys: 'F4', label: 'الطلاب' },
  { keys: 'Ctrl+K', label: 'بحث سريع' },
];
