/**
 * Colours are CSS variables holding `R G B` channels (see scripts/gen-tokens.mjs),
 * so Tailwind can emit real alpha variants such as `border-line/70` and
 * `bg-success-bg/60` instead of silently dropping the class.
 */
const c = (name) => `rgb(var(--color-${name}-rgb) / <alpha-value>)`;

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
          50: c('primary-50'),
          100: c('primary-100'),
          600: c('primary-600'),
          700: c('primary-700'),
          800: c('primary-800'),
        },
        secondary: c('secondary'),
        success: { DEFAULT: c('success'), bg: c('success-bg'), border: c('success-border') },
        danger: { DEFAULT: c('danger'), bg: c('danger-bg'), border: c('danger-border') },
        warning: { DEFAULT: c('warning'), bg: c('warning-bg'), border: c('warning-border') },
        purple: { DEFAULT: c('purple'), bg: c('purple-bg'), border: c('purple-border') },
        neutral: { DEFAULT: c('neutral'), bg: c('neutral-bg'), border: c('neutral-border') },
        info: { DEFAULT: c('info'), bg: c('info-bg') },
        ink: {
          strong: c('text-strong'),
          body: c('text-body'),
          muted: c('text-muted'),
          faint: c('text-faint'),
        },
        surface: c('surface'),
        app: c('app-bg'),
        line: c('border'),
        tablehead: c('table-head'),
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
        panel: '460px',
        popup: '480px',
        keypad: '56px',
      },
      fontSize: {
        page: '24px',
        card: '15px',
        kpi: '34px',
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
