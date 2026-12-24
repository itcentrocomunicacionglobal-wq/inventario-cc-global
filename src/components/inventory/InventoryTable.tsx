import { useState } from 'react';
import {
  Copy,
  Check,
  Eye,
  Pencil,
  ArrowUpDown,
  Repeat,
  UserMinus,
  Wrench,
  Barcode,
  Printer,
  Trash2,
  UserPlus,
  MessageSquare,
} from 'lucide-react';
import type { LaptopAsset, MaintenanceExpedition, SortDirection, SortField } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';
import { buildAssetSummaryText, copyPlainTextToClipboard } from '../../services/assetSummaryService';
import { useNiimbotPrinter } from '../../hooks/useNiimbotPrinter';
import { PrimaryStatusLabel, SubcategoryIcons } from '../ui/StatusText';
import { Pagination } from '../ui/Pagination';
import { EmptyState } from '../ui/EmptyState';

interface InventoryTableProps {
  items: LaptopAsset[];
  totalActive: number;
  hasActiveFilters: boolean;
  expeditionMap?: Map<string, MaintenanceExpedition>;
  currentPage: number;
  pageSize: number;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onClearFilters: () => void;
  onViewDetail: (asset: LaptopAsset) => void;
  onEdit: (asset: LaptopAsset) => void;
  onAssign?: (asset: LaptopAsset) => void;
  onQuickComment?: (asset: LaptopAsset) => void;
  onQuickSwap: (asset: LaptopAsset) => void;
  onRelease: (asset: LaptopAsset) => void;
  onMaintenance: (asset: LaptopAsset) => void;
  onLabel: (asset: LaptopAsset) => void;
  onQuickPrintLabel?: (asset: LaptopAsset) => void;
  onTrash: (asset: LaptopAsset) => void;
}

export function InventoryTable({
  items,
  totalActive,
  hasActiveFilters,
  expeditionMap,
  currentPage,
  pageSize,
  onSort,
  onPageChange,
  onPageSizeChange,
  onClearFilters,
  onViewDetail,
  onEdit,
  onAssign,
  onQuickComment,
  onQuickSwap,
  onRelease,
  onMaintenance,
  onLabel,
  onQuickPrintLabel,
  onTrash,
}: InventoryTableProps) {
  const { hasRole } = useAuth();
  const { t, tr, language } = useLanguage();
  const toast = useToast();
  const printer = useNiimbotPrinter();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const canManage = hasRole(['SUPER_ADMIN', 'IT']);
  const isSuper = hasRole(['SUPER_ADMIN']);

  const totalFiltered = items.length;
  const startIdx = (currentPage - 1) * pageSize;
  const pageItems = items.slice(startIdx, startIdx + pageSize);

  const copyAssetInfo = async (asset: LaptopAsset) => {
    try {
      const openExp = expeditionMap?.get(asset.id) || null;
      const summary = buildAssetSummaryText(
        asset,
        language,
        t.status[asset.primaryStatus],
        openExp
      );
      await copyPlainTextToClipboard(summary);
      setCopiedId(asset.id);
      toast.success(
        formatMessage(t.common.copyAssetSuccess, { consecutive: asset.consecutiveNumber })
      );
      window.setTimeout(() => setCopiedId((prev) => (prev === asset.id ? null : prev)), 1800);
    } catch {
      toast.error(t.common.copyAssetError);
    }
  };

  if (totalFiltered === 0) {
    return (
      <EmptyState
        title={t.common.noResults}
        description={
          hasActiveFilters
            ? t.inventory.emptyFilteredDesc
            : t.inventory.emptyActiveDesc
        }
        actionLabel={hasActiveFilters ? t.common.clearAll : undefined}
        onAction={hasActiveFilters ? onClearFilters : undefined}
      />
    );
  }

  return (
    <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4 space-y-4">
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#334155] text-[11px] font-semibold tracking-wider text-[#94A3B8]">
              <th className="py-3 px-2 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSort('consecutiveNumber')}
                  className="inline-flex items-center gap-1 hover:text-[#F1F5F9]"
                >
                  {t.inventory.cols.consecutive}
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-2 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSort('serial')}
                  className="inline-flex items-center gap-1 hover:text-[#F1F5F9]"
                >
                  {t.inventory.cols.equipment}
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-2 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSort('primaryStatus')}
                  className="inline-flex items-center gap-1 hover:text-[#F1F5F9]"
                >
                  {t.inventory.cols.status}
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-2 whitespace-nowrap">{t.inventory.cols.indicators}</th>
              <th className="py-3 px-2 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSort('assignedUser')}
                  className="inline-flex items-center gap-1 hover:text-[#F1F5F9]"
                >
                  {t.inventory.cols.collaborator}
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-2 whitespace-nowrap">{t.inventory.cols.comments}</th>
              <th className="py-3 px-2 text-right whitespace-nowrap">{t.inventory.cols.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B] text-xs">
            {pageItems.map((asset) => {
              const comment = asset.roujiComment || asset.internalNotes || '';
              return (
                <tr
                  key={asset.id}
                  className="hover:bg-[#162442]/60 transition-colors align-top"
                >
                  {/* Col 1: Consecutivo (unique visible identifier) */}
                  <td className="py-3 px-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onViewDetail(asset)}
                      className="font-mono font-semibold text-[#3B82F6] hover:underline tabular-nums"
                    >
                      #{String(asset.consecutiveNumber).padStart(3, '0')}
                    </button>
                    {asset.isDemo && (
                      <div
                        title={t.inventory.demoTooltip}
                        className="mt-0.5 inline-block ml-1.5 text-[9px] font-bold tracking-wider px-1 py-px rounded bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      >
                        {t.common.demo}
                      </div>
                    )}
                  </td>

                  {/* Col 2: Equipo */}
                  <td className="py-3 px-2 min-w-[200px] max-w-[280px]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onViewDetail(asset)}
                        className="font-mono font-semibold text-[#F1F5F9] hover:text-[#3B82F6] break-all text-left"
                      >
                        {asset.serial}
                      </button>
                      <button
                        type="button"
                        onClick={() => copyAssetInfo(asset)}
                        title={t.common.copyAssetInfo}
                        aria-label={t.common.copyAssetInfo}
                        className="text-[#64748B] hover:text-[#F1F5F9] shrink-0 p-0.5 rounded"
                      >
                        {copiedId === asset.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="text-[11px] text-[#94A3B8] mt-0.5 truncate" title={asset.exactModel}>
                      {asset.brand} · {asset.exactModel}
                    </div>
                    {asset.technicalDescription && (
                      <div className="text-[10px] text-[#64748B] mt-0.5 line-clamp-2" title={asset.technicalDescription}>
                        {asset.technicalDescription}
                      </div>
                    )}
                  </td>

                  {/* Col 3: Estado */}
                  <td className="py-3 px-2 whitespace-nowrap">
                    <PrimaryStatusLabel status={asset.primaryStatus} />
                  </td>

                  {/* Col 4: Indicadores */}
                  <td className="py-3 px-2 min-w-[130px]">
                    <SubcategoryIcons
                      asset={asset}
                      onOpenAsset={() => onViewDetail(asset)}
                    />
                  </td>

                  {/* Col 5: Colaborador */}
                  <td className="py-3 px-2 min-w-[190px] max-w-[250px]">
                    {asset.primaryStatus === 'ASIGNADO' && asset.assignedUser ? (
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-md overflow-hidden bg-[#0B1324] border border-[#334155] shrink-0 flex items-center justify-center text-[10px] font-semibold text-[#94A3B8]">
                          {asset.assignedUser.photoUrl ? (
                            <img
                              src={asset.assignedUser.photoUrl}
                              alt={asset.assignedUser.fullName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            asset.assignedUser.fullName.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[#F1F5F9] font-medium truncate">
                            {asset.assignedUser.fullName}
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate">
                            {asset.assignedUser.cedula ? `${asset.assignedUser.cedula} · ` : ''}
                            {asset.assignedUser.department || t.common.noDepartment}
                          </div>
                        </div>
                      </div>
                    ) : asset.primaryStatus === 'DISPONIBLE' && asset.isLoaned && asset.loanDetails ? (
                      <div className="text-sky-400 font-medium">
                        {formatMessage(t.inventory.onLoanTo, { name: asset.loanDetails.borrowerName })}
                      </div>
                    ) : asset.primaryStatus === 'DISPONIBLE' ? (
                      <div className="text-[#64748B]">{t.inventory.inShelf}</div>
                    ) : (
                      (() => {
                        const openExp = expeditionMap?.get(asset.id);
                        return (
                          <div className="rounded-lg bg-amber-950/25 border border-amber-500/35 px-2.5 py-1.5 space-y-0.5">
                            <div className="text-[11px] font-semibold text-amber-300">
                              {openExp?.intakeReason
                                ? openExp.intakeReason
                                : tr('Motivo pendiente de registrar', 'Reason pending registration', '送修原因待登记')}
                            </div>
                            {openExp?.assignedTechnician && (
                              <div className="text-[10px] text-[#94A3B8] truncate">
                                {tr('Responsable', 'Responsible', '负责人')}: {openExp.assignedTechnician}
                              </div>
                            )}
                          </div>
                        );
                      })()
                    )}
                  </td>

                  {/* Col 6: Comentarios */}
                  <td className="py-3 px-2 max-w-[200px]">
                    <div className="flex items-start gap-1.5 justify-between">
                      {comment ? (
                        <div className="text-[#94A3B8] truncate" title={comment}>
                          {comment}
                        </div>
                      ) : (
                        <span className="text-[#475569]">—</span>
                      )}
                      {canManage && onQuickComment && (
                        <button
                          type="button"
                          onClick={() => onQuickComment(asset)}
                          title={tr('Editar comentarios / observaciones', 'Edit comments / observations', '编辑备注 / 说明')}
                          aria-label={tr('Editar comentarios / observaciones', 'Edit comments / observations', '编辑备注 / 说明')}
                          className="p-1 rounded text-[#64748B] hover:text-sky-400 hover:bg-[#0B1324] shrink-0"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Col 7: Acciones */}
                  <td className="py-3 px-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onViewDetail(asset)}
                        title={t.inventory.viewDetail}
                        className="p-1.5 rounded text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#0B1324]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit(asset)}
                            title={t.inventory.edit}
                            className="p-1.5 rounded text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#0B1324]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {asset.primaryStatus === 'DISPONIBLE' &&
                            !asset.isLoaned &&
                            !asset.isLost &&
                            onAssign && (
                              <button
                                type="button"
                                onClick={() => onAssign(asset)}
                                title={tr('Asignar equipo disponible', 'Assign available asset', '分配可用设备')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/35 transition-colors"
                              >
                                <UserPlus className="w-3 h-3" />
                                <span>{tr('ASIGNAR', 'ASSIGN', '分配')}</span>
                              </button>
                            )}
                          {asset.primaryStatus === 'ASIGNADO' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onQuickSwap(asset)}
                                title={t.inventory.quickSwap}
                                className="p-1.5 rounded text-blue-400 hover:bg-[#0B1324]"
                              >
                                <Repeat className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRelease(asset)}
                                title={t.inventory.release}
                                className="p-1.5 rounded text-amber-400 hover:bg-[#0B1324]"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onMaintenance(asset)}
                            title={t.inventory.mgTooltip}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 transition-colors"
                          >
                            <Wrench className="w-3 h-3" />
                            <span>M&amp;G</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onLabel(asset)}
                            title={t.inventory.previewLabelTooltip}
                            className="p-1.5 rounded text-[#94A3B8] hover:text-[#3B82F6] hover:bg-[#0B1324]"
                          >
                            <Barcode className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={!printer.isConnected}
                            onClick={() => onQuickPrintLabel?.(asset)}
                            title={
                              printer.isConnected
                                ? formatMessage(t.inventory.printConnectedTooltip, { device: printer.deviceName || 'NIIMBOT' })
                                : t.inventory.printDisconnectedTooltip
                            }
                            className="p-1.5 rounded text-[#94A3B8] hover:text-emerald-400 hover:bg-[#0B1324] disabled:opacity-35 disabled:hover:text-[#94A3B8] disabled:hover:bg-transparent disabled:cursor-not-allowed"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {isSuper && (
                            <button
                              type="button"
                              onClick={() => onTrash(asset)}
                              title={t.inventory.trashTooltip}
                              className="p-1.5 rounded text-[#94A3B8] hover:text-rose-400 hover:bg-[#0B1324]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {pageItems.map((asset) => (
          <div
            key={asset.id}
            className="p-3.5 rounded-lg bg-[#0B1324] border border-[#334155] space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => onViewDetail(asset)}
                className="text-left min-w-0"
              >
                <div className="text-xs font-mono font-bold text-[#3B82F6] tabular-nums flex items-center gap-1.5">
                  #{String(asset.consecutiveNumber).padStart(3, '0')} · <span className="text-[#F1F5F9]">{asset.serial}</span>
                  {asset.isDemo && (
                    <span className="text-[9px] font-bold px-1 py-px rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      {t.common.demo}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#94A3B8] truncate mt-0.5">
                  {asset.brand} — {asset.exactModel}
                </div>
                {asset.technicalDescription && (
                  <div className="text-[10px] text-[#64748B] line-clamp-2 mt-0.5">
                    {asset.technicalDescription}
                  </div>
                )}
              </button>
              <PrimaryStatusLabel status={asset.primaryStatus} />
            </div>

            <SubcategoryIcons
              asset={asset}
              onOpenAsset={() => onViewDetail(asset)}
            />

            <div className="text-xs text-[#CBD5E1]">
              {asset.primaryStatus === 'ASIGNADO' && asset.assignedUser
                ? asset.assignedUser.fullName
                : asset.isLoaned && asset.loanDetails
                ? formatMessage(t.inventory.onLoanTo, { name: asset.loanDetails.borrowerName })
                : asset.primaryStatus === 'MANTENIMIENTO_INTERIOR'
                ? (() => {
                    const openExp = expeditionMap?.get(asset.id);
                    return (
                      <div className="rounded-lg bg-amber-950/25 border border-amber-500/35 px-2.5 py-1.5 text-[11px] text-amber-300 font-medium">
                        {openExp?.intakeReason
                          ? openExp.intakeReason
                          : tr('Motivo pendiente de registrar', 'Reason pending registration', '送修原因待登记')}
                      </div>
                    );
                  })()
                : t.inventory.inShelf}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E293B]">
              <button
                type="button"
                onClick={() => copyAssetInfo(asset)}
                title={t.common.copyAssetInfo}
                aria-label={t.common.copyAssetInfo}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-[#162442] text-[#F1F5F9]"
              >
                {copiedId === asset.id ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onViewDetail(asset)}
                className="px-2.5 py-1 text-xs rounded bg-[#162442] text-[#F1F5F9]"
              >
                {t.inventory.viewDetail}
              </button>
              {canManage && (
                <>
                  <button
                    type="button"
                    onClick={() => onEdit(asset)}
                    className="px-2.5 py-1 text-xs rounded bg-[#162442] text-[#F1F5F9]"
                  >
                    {t.inventory.edit}
                  </button>
                  {onQuickComment && (
                    <button
                      type="button"
                      onClick={() => onQuickComment(asset)}
                      title={tr('Comentarios / observaciones', 'Comments / observations', '备注 / 说明')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-[#162442] text-sky-300"
                    >
                      <MessageSquare className="w-3 h-3" />
                      {tr('Nota', 'Note', '备注')}
                    </button>
                  )}
                  {asset.primaryStatus === 'DISPONIBLE' &&
                    !asset.isLoaned &&
                    !asset.isLost &&
                    onAssign && (
                      <button
                        type="button"
                        onClick={() => onAssign(asset)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                      >
                        <UserPlus className="w-3 h-3" />
                        {tr('ASIGNAR', 'ASSIGN', '分配')}
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => onMaintenance(asset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-amber-500/20 text-amber-300 border border-amber-500/30"
                  >
                    <Wrench className="w-3 h-3" />
                    M &amp; G
                  </button>
                  {asset.primaryStatus === 'ASIGNADO' && (
                    <button
                      type="button"
                      onClick={() => onQuickSwap(asset)}
                      className="px-2.5 py-1 text-xs rounded bg-[#162442] text-blue-300"
                    >
                      {t.inventory.quickSwapShort}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onLabel(asset)}
                    className="px-2.5 py-1 text-xs rounded bg-[#162442] text-[#F1F5F9]"
                  >
                    {t.inventory.labelShort}
                  </button>
                  <button
                    type="button"
                    disabled={!printer.isConnected}
                    onClick={() => onQuickPrintLabel?.(asset)}
                    title={
                      printer.isConnected
                        ? formatMessage(t.inventory.printConnectedTooltip, { device: printer.deviceName || 'NIIMBOT' })
                        : t.inventory.printDisconnectedTooltip
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-[#162442] text-emerald-300 disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <Printer className="w-3 h-3" />
                    {t.inventory.printShort}
                  </button>
                  {isSuper && (
                    <button
                      type="button"
                      onClick={() => onTrash(asset)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-rose-950/50 text-rose-300 border border-rose-500/30"
                    >
                      <Trash2 className="w-3 h-3" />
                      {t.inventory.trashShort}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <Pagination
        currentPage={currentPage}
        pageSize={pageSize}
        totalFiltered={totalFiltered}
        totalActive={totalActive}
        hasActiveFilters={hasActiveFilters}
        onPageChange={onPageChange}
        onPageSizeChange={(size) => {
          onPageSizeChange(size);
          onPageChange(1);
        }}
      />
    </div>
  );
}
