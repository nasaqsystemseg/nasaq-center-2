import { useEffect, useState } from 'react';
import { Minus, Square, X, Copy } from 'lucide-react';
import { useAppStore } from '@/store/app';
import { ROUTE_TITLES } from '@/lib/nav';

const dragStyle = { WebkitAppRegion: 'drag' } as React.CSSProperties;
const noDragStyle = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;

export function TitleBar() {
  const route = useAppStore((s) => s.route);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    void window.api.window.isMaximized().then(setMaximized);
  }, []);

  const title = ROUTE_TITLES[route]?.title ?? 'نسق سنتر';

  return (
    <header
      dir="ltr"
      style={dragStyle}
      className="fixed inset-x-0 top-0 z-50 flex h-titlebar select-none items-center border-b border-line/80 bg-surface/95 px-3 backdrop-blur"
    >
      <div className="flex items-center gap-2">
        <div className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-primary-700 to-primary-600 text-[10px] font-bold text-white">
          ن
        </div>
        <span className="text-[12px] font-bold text-ink-strong">نسق سنتر</span>
        <span className="text-[10px] text-ink-faint">|</span>
        <span className="text-[11px] text-ink-muted">{title}</span>
      </div>
      <div className="flex-1" />
      <div className="flex items-center gap-0.5" style={noDragStyle}>
        <button
          type="button"
          aria-label="نسخ معلومات التشخيص"
          title="معلومات التشخيص"
          onClick={() => {
            void window.api.appInfo().then((info) => {
              void navigator.clipboard?.writeText(JSON.stringify(info, null, 2));
            });
          }}
          className="flex h-7 w-7 items-center justify-center rounded text-ink-faint hover:bg-neutral-bg hover:text-ink-body"
        >
          <Copy size={12} />
        </button>
        <button
          type="button"
          aria-label="تصغير"
          onClick={() => window.api.window.minimize()}
          className="flex h-7 w-9 items-center justify-center rounded text-ink-muted hover:bg-neutral-bg hover:text-ink-strong"
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          aria-label="تكبير"
          onClick={() => {
            window.api.window.maximize();
            setMaximized((m) => !m);
          }}
          className="flex h-7 w-9 items-center justify-center rounded text-ink-muted hover:bg-neutral-bg hover:text-ink-strong"
        >
          {maximized ? <Copy size={11} /> : <Square size={11} />}
        </button>
        <button
          type="button"
          aria-label="إغلاق"
          onClick={() => window.api.window.close()}
          className="flex h-7 w-9 items-center justify-center rounded text-ink-muted hover:bg-danger hover:text-white"
        >
          <X size={15} />
        </button>
      </div>
    </header>
  );
}
