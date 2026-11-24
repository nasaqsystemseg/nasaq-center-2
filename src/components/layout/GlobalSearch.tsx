import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { invoke } from '@/services/api';
import { useAppStore } from '@/store/app';
import { PaymentChip } from '@/components/ui/chip';
import { formatCode, formatMoney } from '@/lib/format';
import type { StudentListItem } from '@shared/types';

export function GlobalSearch() {
  const open = useAppStore((s) => s.globalSearchOpen);
  const setOpen = useAppStore((s) => s.setGlobalSearchOpen);
  const navigate = useAppStore((s) => s.navigate);
  const canSearch = useAppStore((s) => s.bootstrap?.permissions.includes('page.students') ?? false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<StudentListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setItems([]);
      setIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !canSearch) return;
    const value = query.trim();
    if (value.length < 1) {
      setItems([]);
      return;
    }
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void invoke<{ items: StudentListItem[] }>('students.list', { q: value, pageSize: 8, status: 'active' })
        .then((result) => {
          if (!alive) return;
          setItems(result.items ?? []);
          setIndex(0);
        })
        .catch(() => alive && setItems([]))
        .finally(() => alive && setLoading(false));
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query, open, canSearch]);

  if (!open) return null;

  const go = (student: StudentListItem) => {
    setOpen(false);
    navigate('students', String(student.id));
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-[#0F2350]/35 p-4 pt-24 animate-fade" onMouseDown={() => setOpen(false)}>
      <div className="w-full max-w-[620px] overflow-hidden rounded-[16px] bg-surface shadow-popup" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Search size={20} className="text-ink-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIndex((i) => Math.min(items.length - 1, i + 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIndex((i) => Math.max(0, i - 1));
              }
              if (e.key === 'Enter' && items[index]) go(items[index]);
            }}
            placeholder="ابحث باسم الطالب أو الكود أو الموبايل..."
            className="h-9 flex-1 bg-transparent text-sm text-ink-strong outline-none placeholder:text-ink-faint"
          />
          <button type="button" aria-label="إغلاق" onClick={() => setOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-neutral-bg">
            <X size={17} />
          </button>
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {!canSearch && <div className="px-4 py-8 text-center text-xs text-ink-muted">البحث السريع متاح لمن لديه صلاحية عرض الطلاب.</div>}
          {canSearch && loading && <div className="px-4 py-6 text-center text-xs text-ink-muted">جارٍ البحث...</div>}
          {canSearch && !loading && query && items.length === 0 && <div className="px-4 py-8 text-center text-xs text-ink-muted">لا توجد نتائج مطابقة</div>}
          {canSearch && !query && (
            <div className="px-4 py-8 text-center text-xs leading-6 text-ink-muted">
              اكتب كود الطالب أو أول حروف الاسم
              <div className="mt-1 text-[10px] text-ink-faint">Enter لفتح أول نتيجة · Esc للإغلاق</div>
            </div>
          )}
          {items.map((student, i) => (
            <button
              key={student.id}
              type="button"
              onMouseEnter={() => setIndex(i)}
              onClick={() => go(student)}
              className={`flex w-full items-center gap-3 border-b border-line/50 px-4 py-2.5 text-right last:border-0 ${i === index ? 'bg-primary-50' : 'hover:bg-primary-50/50'}`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-bold text-primary-700 num">{formatCode(student.code)}
</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-ink-strong">{student.name}</span>
                <span className="block text-[10px] text-ink-muted">
                  {student.gradeName ?? 'بدون صف'} · {student.groupName ?? 'بدون مجموعة'}
                  {student.phone ? ` · ${student.phone}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-[11px] font-semibold text-ink-muted">{student.payment.amountDueCents > 0 ? formatMoney(student.payment.amountDueCents) : ''}</span>
              <PaymentChip state={student.payment.state} size="sm" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
