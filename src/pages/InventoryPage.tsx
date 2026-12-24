import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useNavigate } from 'react-router-dom';
import { Plus, Download, FlaskConical, Trash2 } from 'lucide-react';
import {
  computeMissingCedulaAlert,
  computeMissingPhotoAlert,
  type LaptopAsset,
  type SortDirection,
  type SortField,
} from '../types';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { formatMessage } from '../i18n/translations';
import { exportInventoryToExcel } from '../services/excelExportService';
import {
  getAssetMaintenanceStage,
  getLatestMaintenanceExpeditionMap,
  sendAssetToTrash,
} from '../services/inventoryService';
import {
  buildFullModelInfo,
  normalizeBrandDisplay,
  normalizeCedula,
  normalizeText,
} from '../services/validationService';
import {
  InventorySearchPanel,
  matchesAssetSmartQuery,
} from '../components/inventory/InventorySearchPanel';
import { InventoryTable } from '../components/inventory/InventoryTable';
import { LaptopDetailModal } from '../components/inventory/LaptopDetailModal';
import { LaptopFormModal } from '../components/inventory/LaptopFormModal';
import { NiimbotLabelModal } from '../components/inventory/NiimbotLabelModal';
import { MGModal } from '../components/inventory/MGModal';
import { QuickAssignModal } from '../components/inventory/QuickAssignModal';
import { QuickCommentModal } from '../components/inventory/QuickCommentModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { clearDemoDataset } from '../services/demoSeedService';
import { logLabelPrintBatch } from '../services/leaderAndDocService';
import { useNiimbotPrinter } from '../hooks/useNiimbotPrinter';

export function InventoryPage() {
  const { activeAssets, maintenanceExpeditions, filters, setFilters, resetFilters, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { t, language } = useLanguage();
  const isSuper = hasRole(['SUPER_ADMIN']);
  const printer = useNiimbotPrinter();
  const toast = useToast();
  const navigate = useNavigate();

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sortField, setSortField] = useState<SortField>('consecutiveNumber');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const [detailAssetId, setDetailAssetId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<LaptopAsset | null>(null);
  const [labelAssets, setLabelAssets] = useState<LaptopAsset[]>([]);
  const [trashTarget, setTrashTarget] = useState<LaptopAsset | null>(null);
  const [mgOpen, setMgOpen] = useState(false);
  const [mgAssetId, setMgAssetId] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<LaptopAsset | null>(null);
  const [commentTarget, setCommentTarget] = useState<LaptopAsset | null>(null);
  const [clearDemoOpen, setClearDemoOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setCurrentPage(1);
  }, [filters]);

  const expeditionMap = useMemo(
    () => getLatestMaintenanceExpeditionMap(maintenanceExpeditions),
    [maintenanceExpeditions]
  );

  // Strict Processing Order: 1. Active inventory -> 2. Context/Filters -> 3. Smart Search -> 4. Sort
  const filteredAndSorted = useMemo(() => {
    const normSerial = filters.serialQuery.trim().toUpperCase();
    const normConsecutive = filters.consecutiveQuery.trim();
    const normName = normalizeText(filters.nameQuery);
    const normCedula = normalizeCedula(filters.cedulaQuery).replace(/[^0-9A-Z]/g, '');
    const normModel = normalizeText(filters.modelQuery);
    const normBrand = filters.brandQuery.trim().toUpperCase();

    const filtered = activeAssets.filter((a) => {
      if (filters.statusFilter !== 'TODOS' && a.primaryStatus !== filters.statusFilter) {
        return false;
      }

      if (filters.subcategoryFilter !== 'TODAS') {
        switch (filters.subcategoryFilter) {
          case 'LOANED':
            if (!a.isLoaned) return false;
            break;
          case 'WARRANTY':
            if (!a.isWarranty) return false;
            break;
          case 'TELEWORK':
            if (!a.telework?.isActive) return false;
            break;
          case 'LEADER':
            if (!a.isLeader) return false;
            break;
          case 'LOST':
            if (!a.isLost) return false;
            break;
          case 'MISSING_PHOTO':
            if (!computeMissingPhotoAlert(a)) return false;
            break;
          case 'MISSING_CEDULA':
            if (!computeMissingCedulaAlert(a)) return false;
            break;
        }
      }

      if (filters.maintenanceStageFilter !== 'TODAS') {
        if (a.primaryStatus !== 'MANTENIMIENTO_INTERIOR') return false;
        if (getAssetMaintenanceStage(a, expeditionMap) !== filters.maintenanceStageFilter) {
          return false;
        }
      }

      // Internal filter support for Dashboard charts & cross-module links
      if (normSerial && !a.serial.toUpperCase().includes(normSerial)) {
        return false;
      }
      if (normConsecutive) {
        const paddedConsec = String(a.consecutiveNumber).padStart(3, '0');
        const strippedQuery = normConsecutive.replace(/^0+/, '') || '0';
        const exactMatch =
          String(a.consecutiveNumber) === strippedQuery || paddedConsec === normConsecutive;
        if (!exactMatch && !paddedConsec.includes(normConsecutive) && !String(a.consecutiveNumber).includes(strippedQuery)) {
          return false;
        }
      }
      if (normName) {
        const assignedName = normalizeText(a.assignedUser?.fullName);
        const borrowerName = normalizeText(a.loanDetails?.borrowerName);
        if (!assignedName.includes(normName) && !borrowerName.includes(normName)) return false;
      }
      if (normCedula) {
        const assignedCed = (a.assignedUser?.cedula || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
        const borrowerCed = (a.loanDetails?.borrowerCedula || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
        if (!assignedCed.includes(normCedula) && !borrowerCed.includes(normCedula)) return false;
      }
      if (normModel) {
        const modelInfo = buildFullModelInfo(a.brand, a.exactModel);
        if (filters.modelQuery === '__UNSPECIFIED_MODEL__') {
          if (!modelInfo.isUnspecified) return false;
        } else {
          const fullModel = normalizeText(`${a.brand} ${a.exactModel}`);
          const infoPart = normalizeText(modelInfo.modelPart);
          if (!fullModel.includes(normModel) && infoPart !== normModel) return false;
        }
      }
      if (normBrand) {
        const assetBrand = normalizeBrandDisplay(a.brand, a.exactModel).toUpperCase();
        if (assetBrand !== normBrand) return false;
      }

      // Unified smart search (serial, consecutive, combined tag, collaborator, borrower, cedula, brand, model, location, comments, indicators, status)
      if (!matchesAssetSmartQuery(a, filters.globalQuery)) {
        return false;
      }

      return true;
    });

    const trimmedGlobal = filters.globalQuery.trim().toUpperCase();
    return filtered.sort((a, b) => {
      if (trimmedGlobal) {
        const aExact =
          String(a.consecutiveNumber) === trimmedGlobal || a.serial.toUpperCase() === trimmedGlobal
            ? 0
            : 1;
        const bExact =
          String(b.consecutiveNumber) === trimmedGlobal || b.serial.toUpperCase() === trimmedGlobal
            ? 0
            : 1;
        if (aExact !== bExact) return aExact - bExact;
      }

      let cmp = 0;
      if (sortField === 'consecutiveNumber') {
        cmp = a.consecutiveNumber - b.consecutiveNumber;
      } else if (sortField === 'serial') {
        cmp = a.serial.localeCompare(b.serial);
      } else if (sortField === 'primaryStatus') {
        cmp = a.primaryStatus.localeCompare(b.primaryStatus);
      } else if (sortField === 'assignedUser') {
        cmp = (a.assignedUser?.fullName || '').localeCompare(b.assignedUser?.fullName || '');
      } else {
        cmp = a.updatedAt.localeCompare(b.updatedAt);
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [activeAssets, expeditionMap, filters, sortField, sortDirection]);

  const hasActiveFilters =
    Boolean(filters.globalQuery.trim()) ||
    Boolean(filters.serialQuery) ||
    Boolean(filters.consecutiveQuery) ||
    Boolean(filters.nameQuery) ||
    Boolean(filters.cedulaQuery) ||
    Boolean(filters.modelQuery) ||
    Boolean(filters.brandQuery) ||
    filters.statusFilter !== 'TODOS' ||
    filters.subcategoryFilter !== 'TODAS' ||
    filters.maintenanceStageFilter !== 'TODAS';

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const labelParts: string[] = [];
      if (filters.statusFilter !== 'TODOS') labelParts.push(filters.statusFilter);
      if (filters.subcategoryFilter !== 'TODAS') labelParts.push(filters.subcategoryFilter);
      if (filters.brandQuery) labelParts.push(filters.brandQuery);
      if (filters.maintenanceStageFilter !== 'TODAS') labelParts.push(filters.maintenanceStageFilter);
      const ctxLabel =
        labelParts.length > 0 ? labelParts.join('_') : hasActiveFilters ? 'Filtrado' : 'General';
      const file = await exportInventoryToExcel(filteredAndSorted, ctxLabel, language);
      toast.success(
        formatMessage(t.inventory.exportedMsg, { file, count: filteredAndSorted.length })
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.inventory.exportError);
    } finally {
      setExporting(false);
    }
  };

  const detailAsset = useMemo(
    () => (detailAssetId ? activeAssets.find((a) => a.id === detailAssetId) || null : null),
    [detailAssetId, activeAssets]
  );

  const demoCount = useMemo(
    () => activeAssets.filter((a) => a.isDemo).length,
    [activeAssets]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9] tracking-tight">
              {t.inventory.title}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1 tabular-nums">
            {formatMessage(t.inventory.subtitle, { count: activeAssets.length })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || filteredAndSorted.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>

          {hasRole(['SUPER_ADMIN', 'IT']) && (
            <button
              type="button"
              onClick={() => {
                setEditingAsset(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {t.inventory.registerLaptop}
            </button>
          )}
        </div>
      </div>

      {demoCount > 0 && (
        <div className="bg-amber-950/20 border border-amber-500/40 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-200">
            <FlaskConical className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{formatMessage(t.inventory.demoBanner, { count: demoCount })}</span>
          </div>
          {isSuper && (
            <button
              type="button"
              onClick={() => setClearDemoOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#162442] hover:bg-rose-950/60 text-amber-200 hover:text-rose-300 border border-[#334155] font-medium transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t.inventory.clearDemoBtn}
            </button>
          )}
        </div>
      )}

      <InventorySearchPanel
        filters={filters}
        assets={activeAssets}
        totalMatched={filteredAndSorted.length}
        onChange={setFilters}
        onClearAll={resetFilters}
        onSelectAsset={(a) => setDetailAssetId(a.id)}
      />

      <InventoryTable
        items={filteredAndSorted}
        totalActive={activeAssets.length}
        hasActiveFilters={hasActiveFilters}
        expeditionMap={expeditionMap}
        currentPage={currentPage}
        pageSize={pageSize}
        sortField={sortField}
        sortDirection={sortDirection}
        onSort={handleSort}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        onClearFilters={resetFilters}
        onViewDetail={(a) => setDetailAssetId(a.id)}
        onEdit={(a) => {
          setEditingAsset(a);
          setFormOpen(true);
        }}
        onAssign={(a) => setAssignTarget(a)}
        onQuickComment={(a) => setCommentTarget(a)}
        onQuickSwap={(a) => navigate(`/asignaciones?swap=${encodeURIComponent(a.id)}`)}
        onRelease={(a) => navigate(`/asignaciones?release=${encodeURIComponent(a.id)}`)}
        onMaintenance={(a) => {
          setMgAssetId(a.id);
          setMgOpen(true);
        }}
        onLabel={(a) => setLabelAssets([a])}
        onQuickPrintLabel={async (a) => {
          const res = await printer.printLabels([a]);
          if (res.ok) {
            await logLabelPrintBatch([
              {
                assetId: a.id,
                assetSerial: a.serial,
                assetConsecutive: a.consecutiveNumber,
                quantity: 1,
              },
            ]);
            toast.success(res.message);
          } else {
            toast.error(res.message);
          }
        }}
        onTrash={(a) => {
          if (!isSuper) return;
          setTrashTarget(a);
        }}
      />

      <LaptopDetailModal
        asset={detailAsset}
        open={Boolean(detailAsset)}
        activeMaintenanceExpedition={detailAsset ? expeditionMap.get(detailAsset.id) || null : null}
        onClose={() => setDetailAssetId(null)}
        onOpenLabel={(a) => setLabelAssets([a])}
        onOpenEdit={(a) => {
          setEditingAsset(a);
          setFormOpen(true);
        }}
        onOpenAssign={(a) => setAssignTarget(a)}
      />

      <QuickAssignModal
        open={Boolean(assignTarget)}
        asset={assignTarget}
        onClose={() => setAssignTarget(null)}
      />

      <QuickCommentModal
        open={Boolean(commentTarget)}
        asset={commentTarget}
        onClose={() => setCommentTarget(null)}
      />

      <LaptopFormModal
        open={formOpen}
        assetToEdit={editingAsset}
        onClose={() => setFormOpen(false)}
      />

      <NiimbotLabelModal
        open={labelAssets.length > 0}
        assets={labelAssets}
        onClose={() => setLabelAssets([])}
      />

      <MGModal
        open={mgOpen}
        onClose={() => {
          setMgOpen(false);
          setMgAssetId(null);
        }}
        assetId={mgAssetId}
      />

      <ConfirmDialog
        open={clearDemoOpen}
        onClose={() => setClearDemoOpen(false)}
        title={t.inventory.clearDemoTitle}
        description={t.inventory.clearDemoDesc}
        confirmLabel={t.inventory.clearDemoConfirm}
        destructive
        onConfirm={async () => {
          const res = await clearDemoDataset();
          await refreshAll();
          toast.success(
            formatMessage(t.inventory.demoRemovedMsg, { count: res.removedAssets })
          );
        }}
      />

      <ConfirmDialog
        open={Boolean(trashTarget)}
        onClose={() => setTrashTarget(null)}
        title={t.inventory.trashTitle}
        description={
          trashTarget
            ? formatMessage(t.inventory.trashDesc, {
                consecutive: trashTarget.consecutiveNumber,
                serial: trashTarget.serial,
              })
            : ''
        }
        confirmLabel={t.inventory.trashConfirm}
        destructive
        requireReason
        onConfirm={async (reason) => {
          if (!trashTarget) return;
          await sendAssetToTrash(trashTarget.id, reason);
          await refreshAll();
          toast.success(formatMessage(t.inventory.trashedMsg, { serial: trashTarget.serial }));
        }}
      />
    </div>
  );
}
