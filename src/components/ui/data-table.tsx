import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface Column<T> {
  key: string;
  header: ReactNode;
  render: (row: T, index: number) => ReactNode;
  width?: string;
  className?: string;
  align?: 'start' | 'center' | 'end';
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    onPage: (page: number) => void;
    onPageSize?: (size: number) => void;
  };
  footer?: ReactNode;
  compact?: boolean;
}

function SkeletonRow({ cols }: { cols: number }) {
  return (
    <tr className="h-row border-b border-line/50">
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4">
          <div className="h-3.5 w-full max-w-[140px] animate-pulse rounded bg-neutral-bg" />
        </td>
      ))}
    </tr>
  );
}

function pageList(page: number, totalPages: number): (number | '...')[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages: (number | '...')[] = [1];
  if (page > 3) pages.push('...');
  for (let p = Math.max(2, page - 1); p <= Math.min(totalPages - 1, page + 1); p++) pages.push(p);
  if (page < totalPages - 2) pages.push('...');
  pages.push(totalPages);
  return pages;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  empty,
  onRowClick,
  rowClassName,
  pagination,
  footer,
  compact,
}: DataTableProps<T>) {
  const totalPages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.pageSize)) : 1;
  return (
    <div className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-right">
          <thead className="sticky top-0 z-10 bg-tablehead">
            <tr className="h-11 border-b border-line">
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={{ width: col.width }}
                  className={`px-4 text-[12px] font-semibold text-ink-muted ${col.align === 'center' ? 'text-center' : col.align === 'end' ? 'text-left' : 'text-right'} ${col.className ?? ''}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading &&
              Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={`s${i}`} cols={columns.length} />)}
            {!loading &&
              rows.map((row, index) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                  tabIndex={onRowClick ? 0 : undefined}
                  className={`border-b border-line/50 transition-colors hover:bg-primary-50/60 ${onRowClick ? 'cursor-pointer' : ''} ${compact ? 'h-12' : 'h-row'} ${rowClassName?.(row) ?? ''}`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 text-[13px] text-ink-body ${col.align === 'center' ? 'text-center' : col.align === 'end' ? 'text-left' : 'text-right'} ${col.className ?? ''}`}
                    >
                      {col.render(row, index)}
                    </td>
                  ))}
                </tr>
              ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="py-14">
                  {empty ?? <div className="text-center text-sm text-ink-muted">لا توجد بيانات</div>}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {footer}
      {pagination && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
          <span className="text-xs text-ink-muted">
            عرض {pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1} -{' '}
            {Math.min(pagination.page * pagination.pageSize, pagination.total)} من {pagination.total}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => pagination.onPage(Math.max(1, pagination.page - 1))}
              disabled={pagination.page <= 1}
              aria-label="الصفحة السابقة"
              className="flex h-7 w-7 items-center justify-center rounded border border-line text-ink-muted disabled:opacity-40"
            >
              <ChevronRight size={14} />
            </button>
            {pageList(pagination.page, totalPages).map((p, i) =>
              p === '...' ? (
                <span key={`e${i}`} className="px-1 text-xs text-ink-faint">
                  ...
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => pagination.onPage(p)}
                  className={`h-7 min-w-7 rounded px-1.5 text-xs font-semibold ${
                    p === pagination.page ? 'bg-primary-600 text-white' : 'border border-line text-ink-body hover:bg-primary-50'
                  }`}
                >
                  {p}
                </button>
              ),
            )}
            <button
              type="button"
              onClick={() => pagination.onPage(Math.min(totalPages, pagination.page + 1))}
              disabled={pagination.page >= totalPages}
              aria-label="الصفحة التالية"
              className="flex h-7 w-7 items-center justify-center rounded border border-line text-ink-muted disabled:opacity-40"
            >
              <ChevronLeft size={14} />
            </button>
          </div>
          {pagination.onPageSize ? (
            <label className="flex items-center gap-1.5 text-xs text-ink-muted">
              عرض
              <select
                value={pagination.pageSize}
                onChange={(e) => pagination.onPageSize?.(Number(e.target.value))}
                className="h-7 rounded border border-line bg-surface px-1 text-xs text-ink-body"
              >
                {[20, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}
