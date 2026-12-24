import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  computeMissingCedulaAlert,
  computeMissingPhotoAlert,
  type InventoryFilters,
  type LaptopAsset,
} from '../../types';
import { normalizeText } from '../../services/validationService';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';
import { PrimaryStatusLabel } from '../ui/StatusText';

interface InventorySearchPanelProps {
  filters: InventoryFilters;
  assets: LaptopAsset[];
  totalMatched: number;
  onChange: (next: InventoryFilters) => void;
  onClearAll: () => void;
  onSelectAsset: (asset: LaptopAsset) => void;
}

export function buildAssetSearchHaystack(a: LaptopAsset): string {
  const paddedConsec = String(a.consecutiveNumber).padStart(3, '0');
  const indicatorTokens: string[] = [];
  if (a.isLoaned) indicatorTokens.push('prestamo loan loaned 借用');
  if (a.isWarranty) indicatorTokens.push('garantia warranty 保修');
  if (a.telework?.isActive) indicatorTokens.push('teletrabajo telework 远程办公');
  if (a.isLeader) indicatorTokens.push('lider leader 组长');
  if (a.isLost) indicatorTokens.push('perdida perdido lost 丢失');
  if (computeMissingPhotoAlert(a)) indicatorTokens.push('falta foto missing photo 缺少照片');
  if (computeMissingCedulaAlert(a)) indicatorTokens.push('falta cedula missing id 缺少证件号 缺少身分證字號');

  const statusTokens: Record<string, string> = {
    ASIGNADO: 'asignado assigned 已分配',
    DISPONIBLE: 'disponible available 可用',
    MANTENIMIENTO_INTERIOR: 'mantenimiento interior internal maintenance 内部维修中',
  };

  return [
    a.serial,
    String(a.consecutiveNumber),
    `#${a.consecutiveNumber}`,
    paddedConsec,
    `#${paddedConsec}`,
    a.isDemo ? 'DEMO' : '',
    a.brand,
    a.exactModel,
    a.technicalDescription,
    a.location,
    a.assignedUser?.fullName,
    a.assignedUser?.cedula,
    a.assignedUser?.department,
    a.loanDetails?.borrowerName,
    a.loanDetails?.borrowerCedula,
    a.roujiComment,
    a.internalNotes,
    statusTokens[a.primaryStatus] || a.primaryStatus,
    ...indicatorTokens,
  ]
    .filter(Boolean)
    .map((s) => normalizeText(s))
    .join(' ');
}

export function matchesAssetSmartQuery(a: LaptopAsset, rawQuery: string): boolean {
  const norm = normalizeText(rawQuery);
  if (!norm) return true;
  const haystack = buildAssetSearchHaystack(a);
  const compactHaystack = haystack.replace(/[-\s]/g, '');
  const tokens = norm.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => {
    const cleanTok = tok.replace(/^#/, '');
    if (haystack.includes(cleanTok)) return true;
    const compactTok = cleanTok.replace(/[-]/g, '');
    return compactTok.length > 0 && compactHaystack.includes(compactTok);
  });
}

export function InventorySearchPanel({
  filters,
  assets,
  totalMatched,
  onChange,
  onClearAll,
  onSelectAsset,
}: InventorySearchPanelProps) {
  const { t } = useLanguage();
  const [inputValue, setInputValue] = useState(filters.globalQuery);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setInputValue(filters.globalQuery);
  }, [filters.globalQuery]);

  // 200ms debounce before propagating to full table results (no Search button)
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (inputValue !== filters.globalQuery) {
        onChange({ ...filters, globalQuery: inputValue });
      }
    }, 200);
    return () => window.clearTimeout(id);
  }, [inputValue, filters, onChange]);

  // Close predictive dropdown when clicking outside
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  // Predictive live suggestions across ALL active assets (not just current page)
  const suggestions = useMemo(() => {
    const q = inputValue.trim();
    if (!q) return [];
    return assets
      .filter((a) => matchesAssetSmartQuery(a, q))
      .sort((a, b) => {
        const cleanQ = q.toUpperCase();
        const aExact =
          String(a.consecutiveNumber) === cleanQ || a.serial.toUpperCase() === cleanQ ? 0 : 1;
        const bExact =
          String(b.consecutiveNumber) === cleanQ || b.serial.toUpperCase() === cleanQ ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return a.consecutiveNumber - b.consecutiveNumber;
      })
      .slice(0, 8);
  }, [assets, inputValue]);

  const hasDrilldownFilters =
    filters.statusFilter !== 'TODOS' ||
    filters.subcategoryFilter !== 'TODAS' ||
    filters.maintenanceStageFilter !== 'TODAS' ||
    Boolean(filters.brandQuery) ||
    Boolean(filters.modelQuery) ||
    Boolean(filters.serialQuery) ||
    Boolean(filters.consecutiveQuery) ||
    Boolean(filters.nameQuery) ||
    Boolean(filters.cedulaQuery);

  const hasAnyActive = Boolean(inputValue.trim()) || hasDrilldownFilters;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (!dropdownOpen) setDropdownOpen(true);
      if (suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      if (suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (dropdownOpen && activeIndex >= 0 && suggestions[activeIndex]) {
        const target = suggestions[activeIndex];
        setDropdownOpen(false);
        setActiveIndex(-1);
        onSelectAsset(target);
      } else {
        // Confirm full search results in table immediately
        onChange({ ...filters, globalQuery: inputValue });
        setDropdownOpen(false);
        setActiveIndex(-1);
      }
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveIndex(-1);
    }
  };

  const handleClearSearch = () => {
    setInputValue('');
    setDropdownOpen(false);
    setActiveIndex(-1);
    onClearAll();
    inputRef.current?.focus();
  };

  const showSuggestions = dropdownOpen && inputValue.trim().length > 0;

  return (
    <div ref={containerRef} className="bg-[#111C33] border border-[#334155] rounded-xl p-4 space-y-2.5">
      <div className="relative">
        <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onFocus={() => {
            if (inputValue.trim()) setDropdownOpen(true);
          }}
          onChange={(e) => {
            const val = e.target.value;
            setInputValue(val);
            setDropdownOpen(val.trim().length > 0);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={t.inventory.searchPlaceholder}
          aria-label={t.inventory.searchPlaceholder}
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          autoComplete="off"
          className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none transition-colors"
        />
        {inputValue && (
          <button
            type="button"
            onClick={handleClearSearch}
            aria-label={t.common.clear}
            title={t.common.clear}
            className="p-1 rounded text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442] absolute right-2.5 top-1/2 -translate-y-1/2"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Predictive Dropdown Results */}
        {showSuggestions && (
          <div
            role="listbox"
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 rounded-xl bg-[#0B1324] border border-[#334155] shadow-2xl overflow-hidden"
          >
            {suggestions.length === 0 ? (
              <div className="px-4 py-3 text-xs text-[#94A3B8]">
                {formatMessage(t.inventory.searchNoMatches, { query: inputValue.trim() })}
              </div>
            ) : (
              <>
                <ul className="divide-y divide-[#1E293B] max-h-[340px] overflow-y-auto">
                  {suggestions.map((asset, idx) => {
                    const isHighlighted = idx === activeIndex;
                    const collaboratorName =
                      asset.primaryStatus === 'ASIGNADO' && asset.assignedUser
                        ? asset.assignedUser.fullName
                        : asset.isLoaned && asset.loanDetails
                        ? asset.loanDetails.borrowerName
                        : '';
                    return (
                      <li key={asset.id} role="option" aria-selected={isHighlighted}>
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            setDropdownOpen(false);
                            setActiveIndex(-1);
                            onSelectAsset(asset);
                          }}
                          className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                            isHighlighted ? 'bg-[#162442]' : 'hover:bg-[#162442]/70'
                          }`}
                        >
                          <div className="min-w-0 flex items-center gap-3">
                            <span className="font-mono text-xs font-bold text-[#3B82F6] tabular-nums shrink-0 w-12">
                              #{String(asset.consecutiveNumber).padStart(3, '0')}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-mono font-semibold text-[#F1F5F9] truncate">
                                {asset.serial}{' '}
                                <span className="font-sans font-normal text-[#94A3B8]">
                                  · {asset.brand} {asset.exactModel}
                                </span>
                              </div>
                              {collaboratorName && (
                                <div className="text-[11px] text-[#94A3B8] truncate">
                                  {collaboratorName}
                                </div>
                              )}
                            </div>
                          </div>
                          <PrimaryStatusLabel status={asset.primaryStatus} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="px-4 py-1.5 bg-[#111C33] border-t border-[#1E293B] text-[10px] text-[#64748B] flex items-center justify-between gap-2">
                  <span>{t.inventory.searchHint}</span>
                  <span className="font-mono tabular-nums text-[#94A3B8]">
                    {formatMessage(t.inventory.resultsFound, { count: totalMatched })}
                  </span>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Compact status/count bar when searching or arriving from Dashboard quick-filter */}
      {hasAnyActive && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums text-[#F1F5F9]">
              {formatMessage(t.inventory.resultsFound, { count: totalMatched })}
            </span>
            {hasDrilldownFilters && (
              <>
                <span className="text-[#475569]">·</span>
                <span>{t.inventory.activeFilterLabel}</span>
                {filters.statusFilter !== 'TODOS' && (
                  <span className="font-semibold text-blue-300">
                    {t.status[filters.statusFilter]}
                  </span>
                )}
                {filters.subcategoryFilter !== 'TODAS' && (
                  <span className="font-semibold text-sky-300">
                    + {t.subcategories[filters.subcategoryFilter]}
                  </span>
                )}
                {filters.brandQuery && (
                  <span className="font-semibold text-emerald-300">
                    + {filters.brandQuery}
                  </span>
                )}
                {filters.maintenanceStageFilter !== 'TODAS' && (
                  <span className="font-semibold text-amber-300">
                    + {t.maintenanceStages[filters.maintenanceStageFilter]}
                  </span>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleClearSearch}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] text-[11px] font-medium"
          >
            <X className="w-3 h-3" />
            {t.common.clearAll}
          </button>
        </div>
      )}
    </div>
  );
}
