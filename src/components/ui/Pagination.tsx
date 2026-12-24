import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';

export const PAGE_SIZE_OPTIONS = [10, 50, 100, 200, 1000] as const;

interface PaginationProps {
  currentPage: number;
  pageSize: number;
  totalFiltered: number;
  totalActive: number;
  hasActiveFilters: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

export function Pagination({
  currentPage,
  pageSize,
  totalFiltered,
  totalActive,
  hasActiveFilters,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  const { t } = useLanguage();
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = totalFiltered === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalFiltered, safePage * pageSize);

  const visiblePages: number[] = [];
  const half = 2;
  let from = Math.max(1, safePage - half);
  let to = Math.min(totalPages, safePage + half);
  if (to - from < 4) {
    if (from === 1) to = Math.min(totalPages, from + 4);
    else from = Math.max(1, to - 4);
  }
  for (let p = from; p <= to; p++) visiblePages.push(p);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#334155]">
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A3B8] tabular-nums">
        <span>
          {hasActiveFilters
            ? formatMessage(t.pagination.filteredSummary, {
                start,
                end,
                filtered: totalFiltered,
                total: totalActive,
              })
            : formatMessage(t.pagination.defaultSummary, {
                start,
                end,
                total: totalFiltered,
              })}
        </span>
        <label className="inline-flex items-center gap-2">
          <span>{t.pagination.perPage}</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="rounded-md bg-[#0B1324] border border-[#334155] px-2 py-1 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-1 tabular-nums">
        <button
          type="button"
          onClick={() => onPageChange(1)}
          disabled={safePage <= 1}
          title={t.pagination.firstPage}
          className="p-1.5 rounded-md border border-[#334155] text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442] disabled:opacity-40 disabled:pointer-events-none"
        >
          <ChevronsLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          title={t.pagination.previous}
          className="p-1.5 rounded-md border border-[#334155] text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442] disabled:opacity-40 disabled:pointer-events-none"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        {visiblePages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`min-w-[32px] h-8 px-2 text-xs font-medium rounded-md border transition-colors ${
              p === safePage
                ? 'bg-[#2563EB] border-[#2563EB] text-[#F1F5F9]'
                : 'border-[#334155] text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]'
            }`}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          title={t.pagination.next}
          className="p-1.5 rounded-md border border-[#334155] text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442] disabled:opacity-40 disabled:pointer-events-none"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(totalPages)}
          disabled={safePage >= totalPages}
          title={t.pagination.lastPage}
          className="p-1.5 rounded-md border border-[#334155] text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442] disabled:opacity-40 disabled:pointer-events-none"
        >
          <ChevronsRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
