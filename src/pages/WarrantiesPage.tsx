import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { AlertTriangle, Download, Eye, Paperclip, Plus, ShieldCheck } from 'lucide-react';
import type {
  WarrantyCoverageType,
  WarrantyProcessStatus,
  WarrantyRecord,
} from '../types';
import {
  addWarrantyClaim,
  attachWarrantyDocument,
  createWarranty,
  getWarrantyAlertLevel,
  updateWarrantyStatus,
} from '../services/warrantyService';
import { exportWarrantiesToExcel } from '../services/excelExportService';
import { formatNicaraguaDateTime, getNicaraguaISODate } from '../services/clockService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

const STATUS_OPTIONS: WarrantyProcessStatus[] = [
  'REGISTRADA',
  'ACTIVA',
  'RECLAMO_ABIERTO',
  'ENVIADA_PROVEEDOR',
  'EN_REPARACION',
  'DEVUELTA',
  'VENCIDA',
  'CERRADA',
];

const COVERAGE_OPTIONS: WarrantyCoverageType[] = [
  'FABRICA',
  'PROVEEDOR',
  'EXTENDIDA',
  'REPARACION',
  'OTRA',
];

export default function WarrantiesPage() {
  const { activeAssets, warranties, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const canManage = hasRole(['SUPER_ADMIN', 'IT']);

  const warrantyStatusLabel = (st: WarrantyProcessStatus) => {
    switch (st) {
      case 'REGISTRADA': return tr('Registrada', 'Registered', '已登记');
      case 'ACTIVA': return tr('Activa', 'Active', '生效中');
      case 'RECLAMO_ABIERTO': return tr('Reclamo abierto', 'Open claim', '理赔中');
      case 'ENVIADA_PROVEEDOR': return tr('Enviada a proveedor', 'Sent to vendor', '已寄送供应商');
      case 'EN_REPARACION': return tr('En reparación', 'In repair', '维修中');
      case 'DEVUELTA': return tr('Devuelta', 'Returned', '已退回');
      case 'VENCIDA': return tr('Vencida', 'Expired', '已过期');
      case 'CERRADA': return tr('Cerrada', 'Closed', '已关闭');
    }
  };

  const coverageLabel = (c: WarrantyCoverageType) => {
    switch (c) {
      case 'FABRICA': return tr('Fábrica', 'Factory', '原厂保修');
      case 'PROVEEDOR': return tr('Proveedor', 'Vendor', '供应商保修');
      case 'EXTENDIDA': return tr('Extendida', 'Extended', '延保');
      case 'REPARACION': return tr('Reparación', 'Repair', '维修保修');
      case 'OTRA': return tr('Otra', 'Other', '其他');
    }
  };

  const [statusFilter, setStatusFilter] = useState<'TODAS' | WarrantyProcessStatus>('TODAS');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<WarrantyRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const warrantyId = searchParams.get('warranty');
    if (warrantyId && warranties.length > 0) {
      const found = warranties.find((w) => w.id === warrantyId);
      if (found) {
        setStatusFilter('TODAS');
        setSelected(found);
        setSearchParams({}, { replace: true });
      }
    }
  }, [warranties, searchParams, setSearchParams]);

  const [createForm, setCreateForm] = useState({
    assetId: '',
    provider: '',
    manufacturer: '',
    purchaseDate: '',
    startDate: getNicaraguaISODate(),
    expirationDate: '',
    invoiceNumber: '',
    purchaseOrderNumber: '',
    coverageType: 'PROVEEDOR' as WarrantyCoverageType,
    conditions: '',
    providerContact: '',
    providerPhone: '',
    providerEmail: '',
    observations: '',
    initialStatus: 'ACTIVA' as WarrantyProcessStatus,
  });

  const [claimForm, setClaimForm] = useState({
    failureDescription: '',
    initialDiagnosis: '',
    providerContacted: '',
    caseNumber: '',
    sentDate: getNicaraguaISODate(),
    estimatedResponseDate: '',
    observations: '',
    nextStatus: 'RECLAMO_ABIERTO' as WarrantyProcessStatus,
  });

  const [statusForm, setStatusForm] = useState({
    newStatus: 'ENVIADA_PROVEEDOR' as WarrantyProcessStatus,
    note: '',
  });

  const flaggedWithoutRecord = useMemo(
    () =>
      activeAssets.filter(
        (a) => a.isWarranty && !warranties.some((w) => w.assetId === a.id)
      ),
    [activeAssets, warranties]
  );

  const alertCounts = useMemo(() => {
    const out = { VENCIDA: 0, '15_DIAS': 0, '30_DIAS': 0, '60_DIAS': 0, '90_DIAS': 0 };
    for (const w of warranties) {
      if (w.processStatus === 'CERRADA') continue;
      const lvl = getWarrantyAlertLevel(w);
      if (lvl !== 'VIGENTE') out[lvl]++;
    }
    return out;
  }, [warranties]);

  const filtered = useMemo(
    () => warranties.filter((w) => statusFilter === 'TODAS' || w.processStatus === statusFilter),
    [warranties, statusFilter]
  );

  const handleCreate = async () => {
    setSubmitting(true);
    try {
      await createWarranty(createForm);
      await refreshAll();
      toast.success(tr('Expediente de garantía registrado.', 'Warranty record created.', '保修档案已登记。'));
      setCreateOpen(false);
      setCreateForm({
        assetId: '',
        provider: '',
        manufacturer: '',
        purchaseDate: '',
        startDate: getNicaraguaISODate(),
        expirationDate: '',
        invoiceNumber: '',
        purchaseOrderNumber: '',
        coverageType: 'PROVEEDOR',
        conditions: '',
        providerContact: '',
        providerPhone: '',
        providerEmail: '',
        observations: '',
        initialStatus: 'ACTIVA',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al registrar garantía.', 'Error registering warranty.', '登记保修时出错。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddClaim = async () => {
    if (!selected) return;
    setSubmitting(true);
    try {
      const updated = await addWarrantyClaim({ warrantyId: selected.id, ...claimForm });
      await refreshAll();
      setSelected(updated);
      toast.success(tr('Reclamación agregada al expediente.', 'Claim added to record.', '已添加保修申请。'));
      setClaimForm({
        failureDescription: '',
        initialDiagnosis: '',
        providerContacted: '',
        caseNumber: '',
        sentDate: getNicaraguaISODate(),
        estimatedResponseDate: '',
        observations: '',
        nextStatus: 'RECLAMO_ABIERTO',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo abrir la reclamación.', 'Could not open claim.', '无法发起保修申请。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async () => {
    if (!selected) return;
    setSubmitting(true);
    try {
      const updated = await updateWarrantyStatus({ warrantyId: selected.id, ...statusForm });
      await refreshAll();
      setSelected(updated);
      toast.success(
        tr(
          `Estado actualizado a ${warrantyStatusLabel(statusForm.newStatus)}.`,
          `Status updated to ${warrantyStatusLabel(statusForm.newStatus)}.`,
          `状态已更新为：${warrantyStatusLabel(statusForm.newStatus)}。`
        )
      );
      setStatusForm({ ...statusForm, note: '' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al actualizar estado.', 'Error updating status.', '更新状态失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAttach = async (file: File) => {
    if (!selected) return;
    try {
      const updated = await attachWarrantyDocument(selected.id, file);
      await refreshAll();
      setSelected(updated);
      toast.success(
        tr(
          `Documento "${file.name}" guardado localmente en IndexedDB.`,
          `Document "${file.name}" saved locally in IndexedDB.`,
          `文档“${file.name}”已保存在本地浏览器存储中。`
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al adjuntar documento.', 'Error attaching document.', '附加文档失败。'));
    }
  };

  const totalAlerts =
    alertCounts.VENCIDA +
    alertCounts['15_DIAS'] +
    alertCounts['30_DIAS'] +
    alertCounts['60_DIAS'] +
    alertCounts['90_DIAS'];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">{tr('Garantías', 'Warranties', '保修管理')}</h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Control de vigencias, reclamaciones con proveedor y documentos locales asociados.',
              'Track warranty coverage periods, vendor claims, and associated local documents.',
              '管理保修有效期、供应商理赔及本地关联文档。'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting || filtered.length === 0}
            onClick={async () => {
              setExporting(true);
              try {
                const file = await exportWarrantiesToExcel(filtered, language, statusFilter);
                toast.success(tr(`Excel generado: ${file} (${filtered.length} registros).`, `Excel generated: ${file} (${filtered.length} rows).`, `已生成 Excel：${file}（${filtered.length} 条）。`));
              } catch (err) {
                toast.error(err instanceof Error ? err.message : tr('Error al exportar Excel.', 'Error exporting Excel.', '导出 Excel 失败。'));
              } finally {
                setExporting(false);
              }
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {tr('Registrar garantía', 'Register warranty', '登记保修')}
            </button>
          )}
        </div>
      </div>

      {/* Expiration Alerts Banner */}
      {totalAlerts > 0 && (
        <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-4 flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2 text-amber-300 font-semibold">
            <AlertTriangle className="w-4 h-4" />
            {tr('Alertas de vencimiento', 'Expiration alerts', '到期提醒')}
          </div>
          <div className="flex flex-wrap gap-4 font-mono tabular-nums text-[#F1F5F9]">
            <span>{tr('Vencidas', 'Expired', '已过期')}: <strong className="text-rose-400">{alertCounts.VENCIDA}</strong></span>
            <span>{tr('≤ 15 días', '≤ 15 days', '≤ 15 天')}: <strong className="text-orange-400">{alertCounts['15_DIAS']}</strong></span>
            <span>{tr('≤ 30 días', '≤ 30 days', '≤ 30 天')}: <strong className="text-amber-300">{alertCounts['30_DIAS']}</strong></span>
            <span>{tr('≤ 60 días', '≤ 60 days', '≤ 60 天')}: <strong className="text-sky-300">{alertCounts['60_DIAS']}</strong></span>
            <span>{tr('≤ 90 días', '≤ 90 days', '≤ 90 天')}: <strong className="text-[#94A3B8]">{alertCounts['90_DIAS']}</strong></span>
          </div>
        </div>
      )}

      {flaggedWithoutRecord.length > 0 && (
        <div className="bg-[#111C33] border border-indigo-500/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-indigo-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {tr(
                `Existen ${flaggedWithoutRecord.length} equipo(s) marcados con garantía desde la importación sin expediente detallado aún.`,
                `There are ${flaggedWithoutRecord.length} equipment item(s) flagged with warranty from import without a detailed record yet.`,
                `有 ${flaggedWithoutRecord.length} 台导入时标记为在保的设备尚未建立详细档案。`
              )}
            </span>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setCreateForm((prev) => ({
                  ...prev,
                  assetId: flaggedWithoutRecord[0].id,
                  provider: flaggedWithoutRecord[0].warrantyDetails?.provider || 'GlobalPro',
                }));
                setCreateOpen(true);
              }}
              className="px-3 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
            >
              {tr('Crear expediente', 'Create record', '创建档案')}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-b border-[#334155] pb-3">
        <button
          type="button"
          onClick={() => setStatusFilter('TODAS')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
            statusFilter === 'TODAS'
              ? 'bg-[#2563EB] text-[#F1F5F9]'
              : 'bg-[#111C33] text-[#94A3B8] border border-[#334155]'
          }`}
        >
          {tr('Todas', 'All', '全部')} ({warranties.length})
        </button>
        {STATUS_OPTIONS.map((st) => {
          const count = warranties.filter((w) => w.processStatus === st).length;
          if (count === 0 && statusFilter !== st) return null;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                statusFilter === st
                  ? 'bg-[#2563EB] text-[#F1F5F9]'
                  : 'bg-[#111C33] text-[#94A3B8] border border-[#334155]'
              }`}
            >
              {warrantyStatusLabel(st)} ({count})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={tr('Sin expedientes de garantía', 'No warranty records', '暂无保修档案')}
          description={tr(
            'Registre una garantía para llevar control de fechas de vencimiento, reclamaciones y adjuntos.',
            'Register a warranty to track expiration dates, claims, and attachments.',
            '请登记保修以跟踪到期日、理赔和附件。'
          )}
          actionLabel={canManage ? tr('Registrar garantía', 'Register warranty', '登记保修') : undefined}
          onAction={canManage ? () => setCreateOpen(true) : undefined}
        />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                  <th className="py-3 px-4 font-medium">{tr('Proveedor', 'Vendor', '供应商')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Cobertura', 'Coverage', '保修类型')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Vencimiento', 'Expiration', '到期日期')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Alerta', 'Alert', '预警')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Proceso', 'Status', '进度状态')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Reclamos', 'Claims', '理赔次数')}</th>
                  <th className="py-3 px-4 font-medium text-right">{tr('Acción', 'Action', '操作')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {filtered.map((w) => {
                  const lvl = getWarrantyAlertLevel(w);
                  return (
                    <tr key={w.id} className="hover:bg-[#162442]/50">
                      <td className="py-2.5 px-4 font-mono font-bold text-[#F1F5F9]">{w.assetConsecutive}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-mono text-[#F1F5F9]">{w.assetSerial}</div>
                        <div className="text-[#94A3B8] truncate max-w-[180px]">{w.brand} {w.exactModel}</div>
                      </td>
                      <td className="py-2.5 px-4 text-[#F1F5F9]">{w.provider}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8]">{coverageLabel(w.coverageType)}</td>
                      <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{w.expirationDate || '—'}</td>
                      <td className="py-2.5 px-4 font-medium">
                        {lvl === 'VENCIDA' && <span className="text-rose-400">{tr('Vencida', 'Expired', '已过期')}</span>}
                        {lvl === '15_DIAS' && <span className="text-orange-400">{tr('≤ 15 días', '≤ 15 days', '≤ 15 天')}</span>}
                        {lvl === '30_DIAS' && <span className="text-amber-300">{tr('≤ 30 días', '≤ 30 days', '≤ 30 天')}</span>}
                        {lvl === '60_DIAS' && <span className="text-sky-300">{tr('≤ 60 días', '≤ 60 days', '≤ 60 天')}</span>}
                        {lvl === '90_DIAS' && <span className="text-[#94A3B8]">{tr('≤ 90 días', '≤ 90 days', '≤ 90 天')}</span>}
                        {lvl === 'VIGENTE' && <span className="text-emerald-400">{tr('Vigente', 'Valid', '有效')}</span>}
                      </td>
                      <td className="py-2.5 px-4 text-indigo-300 font-semibold">{warrantyStatusLabel(w.processStatus)}</td>
                      <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{w.claims.length}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(w);
                            setStatusForm({ newStatus: w.processStatus, note: '' });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {tr('Gestionar', 'Manage', '管理')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Warranty Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tr('Registrar Expediente de Garantía', 'Register Warranty Record', '登记保修档案')}
        maxWidth="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleCreate}
              className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting ? tr('Guardando...', 'Saving...', '保存中...') : tr('Guardar garantía', 'Save warranty', '保存保修')}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Equipo *', 'Equipment *', '设备 *')}</label>
            <select
              value={createForm.assetId}
              onChange={(e) => setCreateForm({ ...createForm, assetId: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              <option value="">{tr('— Seleccione laptop —', '— Select laptop —', '— 请选择笔记本电脑 —')}</option>
              {activeAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.consecutiveNumber} · {a.serial} · {a.brand} {a.exactModel}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Proveedor *', 'Vendor *', '供应商 *')}</label>
            <input
              value={createForm.provider}
              onChange={(e) => setCreateForm({ ...createForm, provider: e.target.value })}
              placeholder={tr('Ej. GlobalPro, Dell', 'e.g. GlobalPro, Dell', '例如：GlobalPro、Dell')}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Tipo de cobertura', 'Coverage type', '保修类型')}</label>
            <select
              value={createForm.coverageType}
              onChange={(e) => setCreateForm({ ...createForm, coverageType: e.target.value as WarrantyCoverageType })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              {COVERAGE_OPTIONS.map((c) => <option key={c} value={c}>{coverageLabel(c)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Inicio vigencia', 'Start date', '生效日期')}</label>
            <input
              type="date"
              value={createForm.startDate}
              onChange={(e) => setCreateForm({ ...createForm, startDate: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Fecha vencimiento', 'Expiration date', '到期日期')}</label>
            <input
              type="date"
              value={createForm.expirationDate}
              onChange={(e) => setCreateForm({ ...createForm, expirationDate: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Factura', 'Invoice number', '发票号')}</label>
            <input
              value={createForm.invoiceNumber}
              onChange={(e) => setCreateForm({ ...createForm, invoiceNumber: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Orden de compra (factura)', 'Purchase order (invoice)', '采购单号（发票资料）')}</label>
            <input
              value={createForm.purchaseOrderNumber}
              onChange={(e) => setCreateForm({ ...createForm, purchaseOrderNumber: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Contacto proveedor', 'Vendor contact', '供应商联系人')}</label>
            <input
              value={createForm.providerContact}
              onChange={(e) => setCreateForm({ ...createForm, providerContact: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Teléfono / Correo', 'Phone / Email', '电话 / 邮箱')}</label>
            <input
              value={createForm.providerPhone}
              onChange={(e) => setCreateForm({ ...createForm, providerPhone: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Condiciones / Observaciones', 'Terms / Observations', '条款 / 备注')}</label>
            <textarea
              rows={2}
              value={createForm.observations}
              onChange={(e) => setCreateForm({ ...createForm, observations: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
        </div>
      </Modal>

      {/* Warranty Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`${tr('Garantía', 'Warranty', '保修')} — ${selected?.assetConsecutive || ''} (${selected?.assetSerial || ''})`}
        subtitle={
          selected
            ? `${selected.provider} · ${coverageLabel(selected.coverageType)} · ${tr('Estado', 'Status', '状态')}: ${warrantyStatusLabel(selected.processStatus)}`
            : ''
        }
        maxWidth="4xl"
      >
        {selected && (
          <div className="space-y-6 text-xs">
            {/* Update Process Status */}
            {canManage && (
              <div className="bg-[#0B1324] border border-[#334155] rounded-xl p-4 space-y-3">
                <h3 className="font-semibold text-[#F1F5F9]">{tr('Actualizar estado del proceso', 'Update process status', '更新处理状态')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={statusForm.newStatus}
                    onChange={(e) => setStatusForm({ ...statusForm, newStatus: e.target.value as WarrantyProcessStatus })}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  >
                    {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{warrantyStatusLabel(s)}</option>)}
                  </select>
                  <input
                    value={statusForm.note}
                    onChange={(e) => setStatusForm({ ...statusForm, note: e.target.value })}
                    placeholder={tr('Nota de seguimiento...', 'Follow-up note...', '跟进备注...')}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleUpdateStatus}
                    className="px-4 py-2 bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] font-medium rounded-lg"
                  >
                    {tr('Actualizar estado', 'Update status', '更新状态')}
                  </button>
                </div>
              </div>
            )}

            {/* Add Claim */}
            {canManage && (
              <div className="bg-[#0B1324] border border-[#334155] rounded-xl p-4 space-y-3">
                <h3 className="font-semibold text-[#F1F5F9]">{tr('Abrir reclamación de garantía', 'Open warranty claim', '发起保修申请')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    value={claimForm.failureDescription}
                    onChange={(e) => setClaimForm({ ...claimForm, failureDescription: e.target.value })}
                    placeholder={tr('Descripción de la falla *', 'Failure description *', '故障描述 *')}
                    className="sm:col-span-2 rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                  <input
                    value={claimForm.caseNumber}
                    onChange={(e) => setClaimForm({ ...claimForm, caseNumber: e.target.value })}
                    placeholder={tr('Número de caso proveedor', 'Vendor case number', '供应商工单号')}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                  <input
                    value={claimForm.providerContacted}
                    onChange={(e) => setClaimForm({ ...claimForm, providerContacted: e.target.value })}
                    placeholder={tr('Contacto proveedor', 'Vendor contact', '供应商联系人')}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                  <input
                    value={claimForm.initialDiagnosis}
                    onChange={(e) => setClaimForm({ ...claimForm, initialDiagnosis: e.target.value })}
                    placeholder={tr('Diagnóstico inicial', 'Initial diagnosis', '初步诊断')}
                    className="sm:col-span-2 rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleAddClaim}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-[#F1F5F9] font-medium rounded-lg"
                >
                  {tr('Registrar reclamación', 'Register claim', '提交理赔')}
                </button>
              </div>
            )}

            {/* Claims History */}
            <div className="space-y-2">
              <h3 className="font-semibold text-[#F1F5F9]">
                {tr('Reclamaciones registradas', 'Registered claims', '已登记理赔')} ({selected.claims.length})
              </h3>
              {selected.claims.length === 0 ? (
                <p className="text-[#94A3B8]">{tr('Sin reclamaciones registradas todavía.', 'No claims registered yet.', '暂无理赔记录。')}</p>
              ) : (
                selected.claims.map((c) => (
                  <div key={c.id} className="p-3 rounded-lg bg-[#0B1324] border border-[#334155] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F1F5F9]">
                        {tr('Caso', 'Case', '工单')}: {c.caseNumber || tr('Pendiente', 'Pending', '待定')} — {c.providerContacted}
                      </span>
                      <span className="text-indigo-300 font-semibold">{c.status}</span>
                    </div>
                    <p className="text-[#F1F5F9]">{c.failureDescription}</p>
                    <p className="text-[#94A3B8]">{formatNicaraguaDateTime(c.claimDate, language)} · {c.responsibleActor.fullName}</p>
                  </div>
                ))
              )}
            </div>

            {/* Local Attachments */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-[#F1F5F9]">
                  {tr('Documentos adjuntos locales', 'Local attachments', '本地附件')} ({selected.attachments.length})
                </h3>
                {canManage && (
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg">
                    <Paperclip className="w-3.5 h-3.5" />
                    {tr('Adjuntar archivo (local)', 'Attach file (local)', '添加附件（本地）')}
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleAttach(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                {tr(
                  'Nota: Los adjuntos se almacenan localmente en IndexedDB dentro de este navegador.',
                  'Note: Attachments are stored locally in IndexedDB inside this browser.',
                  '提示：附件保存在当前浏览器的本地 IndexedDB 中。'
                )}
              </p>
              {selected.attachments.map((att) => (
                <div key={att.id} className="flex items-center justify-between p-2 rounded bg-[#0B1324] border border-[#334155]">
                  <span className="text-[#F1F5F9]">{att.fileName}</span>
                  <span className="text-[#94A3B8] font-mono">{Math.round(att.size / 1024)} KB</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
