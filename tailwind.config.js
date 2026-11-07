/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)'],
      },
      colors: {
        primary: {
          50: 'var(--color-primary-50)',
          100: 'var(--color-primary-100)',
          600: 'var(--color-primary-600)',
          700: 'var(--color-primary-700)',
          800: 'var(--color-primary-800)',
        },
        secondary: 'var(--color-secondary)',
        success: { DEFAULT: 'var(--color-success)', bg: 'var(--color-success-bg)', border: 'var(--color-success-border)' },
        danger: { DEFAULT: 'var(--color-danger)', bg: 'var(--color-danger-bg)', border: 'var(--color-danger-border)' },
        warning: { DEFAULT: 'var(--color-warning)', bg: 'var(--color-warning-bg)', border: 'var(--color-warning-border)' },
        purple: { DEFAULT: 'var(--color-purple)', bg: 'var(--color-purple-bg)', border: 'var(--color-purple-border)' },
        neutral: { DEFAULT: 'var(--color-neutral)', bg: 'var(--color-neutral-bg)', border: 'var(--color-neutral-border)' },
        info: { DEFAULT: 'var(--color-info)', bg: 'var(--color-info-bg)' },
        ink: {
          strong: 'var(--color-text-strong)',
          body: 'var(--color-text-body)',
          muted: 'var(--color-text-muted)',
          faint: 'var(--color-text-faint)',
        },
        surface: 'var(--color-surface)',
        app: 'var(--color-app-bg)',
        line: 'var(--color-border)',
        tablehead: 'var(--color-table-head)',
      },
      borderRadius: {
        card: 'var(--radius-card)',
        control: 'var(--radius-control)',
        chip: 'var(--radius-chip)',
        key: 'var(--radius-key)',
        popup: 'var(--radius-popup)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        panel: 'var(--shadow-panel)',
        popup: 'var(--shadow-popup)',
      },
      spacing: {
        card: '20px',
        // Layout constants also drive inset/margin utilities (top-titlebar,
        // ms-sidebar). Tailwind resolves `top-*`/`ms-*` from the spacing scale,
        // so they must live here rather than only under width/height.
        sidebar: '200px',
        sidebarcol: '72px',
        titlebar: '36px',
      },
      height: {
        field: '44px',
        btn: '40px',
        btnlg: '60px',
        code: '56px',
        row: '52px',
        keypad: '56px',
        titlebar: '36px',
      },
      width: {
        sidebar: '200px',
        sidebarcol: '72px',
        panel: '400px',
        popup: '480px',
        keypad: '56px',
      },
      fontSize: {
        page: '24px',
        card: '15px',
        kpi: '34px',
        tablehead: '12px',
        helper: '11px',
      },
      transitionDuration: {
        panel: '180ms',
        popup: '120ms',
        toast: '200ms',
      },
    },
  },
  plugins: [],
};
