import { useEffect, useState } from 'react';
import { Minus, Square, X, Copy } from 'lucide-react';
import { useAppStore } from '@/store/app';
import { ROUTE_TITLES } from '@/lib/nav';
import { Logo } from '@/components/ui/logo';

const dragStyle = { WebkitAppRegion: 'drag' } as React.CSSProperties;
const noDragStyle = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;

/**
 * Copies through a temporary textarea when the async Clipboard API is refused
 * (Electron denies clipboard-write while the window is not focused).
 */
function legacyCopy(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(area);
  return ok;
}

export function TitleBar() {
  const route = useAppStore((s) => s.route);
  const toast = useAppStore((s) => s.toast);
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
        <Logo variant="mark" className="h-5 w-5 rounded-[5px]" />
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
          onClick={async () => {
            try {
              const info = await window.api.appInfo();
              const text = JSON.stringify(info, null, 2);
              try {
                await navigator.clipboard.writeText(text);
              } catch {
                // Electron denies clipboard-write while the window is unfocused;
                // the deprecated path still copies and keeps the button usable.
                if (!legacyCopy(text)) throw new Error('copy refused');
              }
              toast('success', 'تم نسخ معلومات التشخيص');
            } catch {
              toast('error', 'تعذر نسخ معلومات التشخيص');
            }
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
          aria-label="إغلاق البرنامج"
          title="إغلاق البرنامج"
          onClick={() => window.api.window.close()}
          className="flex h-7 w-9 items-center justify-center rounded text-ink-muted hover:bg-danger hover:text-white"
        >
          <X size={15} />
        </button>
      </div>
    </header>
  );
}
