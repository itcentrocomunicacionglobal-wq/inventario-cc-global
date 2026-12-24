import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useSearchParams } from 'react-router-dom';
import { Download, Eye, Plus, Wrench } from 'lucide-react';
import type {
  MaintenanceExpedition,
  MaintenancePriority,
  MaintenanceStatus,
} from '../types';
import {
  addMaintenanceDiagnosis,
  addMaintenanceRepair,
  closeMaintenanceExpedition,
  computeAverageMaintenanceDays,
  intakeToMaintenance,
  linkBackupLoanToExpedition,
} from '../services/maintenanceService';
import { exportMaintenanceToExcel } from '../services/excelExportService';
import { formatNicaraguaDateTime, getNicaraguaISODate } from '../services/clockService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

export default function MaintenancePage() {
  const { activeAssets, maintenanceExpeditions, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canManage = hasRole(['SUPER_ADMIN', 'IT']);

  const mntStatusLabel = (st: MaintenanceStatus) => {
    switch (st) {
      case 'RECIBIDO': return tr('Recibido', 'Received', '已接收');
      case 'EN_DIAGNOSTICO': return tr('En diagnóstico', 'In diagnosis', '诊断中');
      case 'PENDIENTE_REPUESTO': return tr('Pendiente de repuesto', 'Waiting for parts', '待配件');
      case 'EN_REPARACION': return tr('En reparación', 'In repair', '维修中');
      case 'EN_PRUEBAS': return tr('En pruebas', 'In testing', '测试中');
      case 'REPARADO': return tr('Reparado', 'Repaired', '已修复');
      case 'NO_REPARABLE': return tr('No reparable', 'Unrepairable', '无法修复');
      case 'CERRADO': return tr('Cerrado', 'Closed', '已结案');
    }
  };

  const priorityLabel = (p: MaintenancePriority) => {
    switch (p) {
      case 'BAJA': return tr('Baja', 'Low', '低');
      case 'MEDIA': return tr('Media', 'Medium', '中');
      case 'ALTA': return tr('Alta', 'High', '高');
      case 'CRITICA': return tr('Crítica', 'Critical', '紧急');
    }
  };

  const outcomeLabel = (o: 'REPARADO' | 'NO_REPARABLE') =>
    o === 'REPARADO'
      ? tr('Reparado', 'Repaired', '已修复')
      : tr('No reparable', 'Unrepairable', '无法修复');

  const detailTabLabel = (tab: 'DIAGNOSTICO' | 'REPARACION' | 'RESPALDO' | 'CIERRE') => {
    switch (tab) {
      case 'DIAGNOSTICO': return tr('Diagnóstico', 'Diagnosis', '诊断');
      case 'REPARACION': return tr('Reparación', 'Repair', '维修');
      case 'RESPALDO': return tr('Respaldo', 'Backup', '备用机');
      case 'CIERRE': return tr('Cierre', 'Closure', '结案');
    }
  };

  const [statusFilter, setStatusFilter] = useState<'ABIERTOS' | 'CERRADO' | 'TODOS'>('ABIERTOS');
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [selected, setSelected] = useState<MaintenanceExpedition | null>(null);
  const [detailTab, setDetailTab] = useState<'DIAGNOSTICO' | 'REPARACION' | 'RESPALDO' | 'CIERRE'>('DIAGNOSTICO');
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [intakeForm, setIntakeForm] = useState({
    assetId: '',
    deliveredByName: '',
    deliveredByCedula: '',
    department: '',
    intakeReason: 'Falla técnica',
    problemDescription: '',
    physicalConditionOnIntake: 'En revisión',
    accessoriesReceived: 'Cargador',
    assignedTechnician: '',
    priority: 'MEDIA' as MaintenancePriority,
    observations: '',
    releaseAssignmentIfAssigned: false,
  });

  const [diagForm, setDiagForm] = useState({
    reportedFailure: '',
    technicalDiagnosis: '',
    affectedComponents: '',
    testsPerformed: '',
    testResults: '',
    recommendation: '',
    newStatus: 'EN_DIAGNOSTICO' as MaintenanceStatus,
  });

  const [repairForm, setRepairForm] = useState({
    workPerformed: '',
    componentRepaired: '',
    componentReplaced: '',
    partUsed: '',
    quantity: 1,
    partNumber: '',
    cost: '',
    result: 'Exitoso',
    newStatus: 'EN_REPARACION' as MaintenanceStatus,
  });

  const [backupForm, setBackupForm] = useState({
    backupAssetId: '',
    recipientName: '',
    expectedReturnDate: getNicaraguaISODate(),
    notes: '',
  });

  const [closeForm, setCloseForm] = useState({
    outcome: 'REPARADO' as 'REPARADO' | 'NO_REPARABLE',
    finalDiagnosis: '',
    repairSummary: '',
    testResult: 'Pruebas aprobadas',
    finalPhysicalCondition: 'Funcional',
    notes: '',
  });

  useEffect(() => {
    const intakeId = searchParams.get('intake');
    if (intakeId) {
      const found = activeAssets.find((a) => a.id === intakeId);
      if (found) {
        setIntakeForm((prev) => ({
          ...prev,
          assetId: found.id,
          deliveredByName: found.assignedUser?.fullName || 'Bodega IT',
          deliveredByCedula: found.assignedUser?.cedula || '',
          department: found.assignedUser?.department || 'IT',
          releaseAssignmentIfAssigned: false,
        }));
        setIntakeOpen(true);
        setSearchParams({}, { replace: true });
      }
      return;
    }
    const expId = searchParams.get('exp');
    if (expId && maintenanceExpeditions.length > 0) {
      const foundExp = maintenanceExpeditions.find((e) => e.id === expId);
      if (foundExp) {
        setStatusFilter('TODOS');
        setSelected(foundExp);
        setSearchParams({}, { replace: true });
      }
    }
  }, [activeAssets, maintenanceExpeditions, searchParams, setSearchParams]);

  const selectedIntakeAsset = useMemo(
    () => activeAssets.find((a) => a.id === intakeForm.assetId),
    [activeAssets, intakeForm.assetId]
  );

  const availableBackups = useMemo(
    () =>
      activeAssets.filter(
        (a) =>
          a.primaryStatus === 'DISPONIBLE' &&
          !a.isLoaned &&
          !a.isLost &&
          a.id !== selected?.assetId
      ),
    [activeAssets, selected]
  );

  const kpis = useMemo(() => {
    const open = maintenanceExpeditions.filter((e) => e.status !== 'CERRADO');
    return {
      open: open.length,
      diagnosis: open.filter((e) => e.status === 'EN_DIAGNOSTICO').length,
      waitingParts: open.filter((e) => e.status === 'PENDIENTE_REPUESTO').length,
      inRepair: open.filter((e) => e.status === 'EN_REPARACION').length,
      inTests: open.filter((e) => e.status === 'EN_PRUEBAS').length,
      repaired: maintenanceExpeditions.filter((e) => e.closure?.outcome === 'REPARADO').length,
      nonRepairable: maintenanceExpeditions.filter((e) => e.closure?.outcome === 'NO_REPARABLE').length,
      avgDays: computeAverageMaintenanceDays(maintenanceExpeditions),
    };
  }, [maintenanceExpeditions]);

  const filtered = useMemo(() => {
    if (statusFilter === 'TODOS') return maintenanceExpeditions;
    if (statusFilter === 'CERRADO') return maintenanceExpeditions.filter((e) => e.status === 'CERRADO');
    return maintenanceExpeditions.filter((e) => e.status !== 'CERRADO');
  }, [maintenanceExpeditions, statusFilter]);

  const handleIntake = async () => {
    setSubmitting(true);
    try {
      await intakeToMaintenance(intakeForm);
      await refreshAll();
      toast.success(
        tr(
          'Equipo ingresado a mantenimiento interior con expediente creado.',
          'Equipment admitted to internal maintenance with record created.',
          '设备已转入内部维修并建立工单。'
        )
      );
      setIntakeOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo registrar el ingreso.', 'Could not register intake.', '无法登记入修。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddDiagnosis = async () => {
    if (!selected) return;
    setSubmitting(true);
    try {
      const updated = await addMaintenanceDiagnosis({ expeditionId: selected.id, ...diagForm });
      await refreshAll();
      setSelected(updated);
      toast.success(tr('Diagnóstico registrado.', 'Diagnosis recorded.', '诊断记录已保存。'));
      setDiagForm({
        reportedFailure: '',
        technicalDiagnosis: '',
        affectedComponents: '',
        testsPerformed: '',
        testResults: '',
        recommendation: '',
        newStatus: 'EN_DIAGNOSTICO',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al registrar diagnóstico.', 'Error recording diagnosis.', '保存诊断失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddRepair = async () => {
    if (!selected) return;
    setSubmitting(true);
    try {
      const updated = await addMaintenanceRepair({ expeditionId: selected.id, ...repairForm });
      await refreshAll();
      setSelected(updated);
      toast.success(tr('Intervención/repuesto registrado.', 'Repair/part recorded.', '维修/配件记录已保存。'));
      setRepairForm({
        workPerformed: '',
        componentRepaired: '',
        componentReplaced: '',
        partUsed: '',
        quantity: 1,
        partNumber: '',
        cost: '',
        result: 'Exitoso',
        newStatus: 'EN_REPARACION',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al registrar reparación.', 'Error recording repair.', '登记维修失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkBackup = async () => {
    if (!selected || !backupForm.backupAssetId) return;
    setSubmitting(true);
    try {
      const updated = await linkBackupLoanToExpedition({ expeditionId: selected.id, ...backupForm });
      await refreshAll();
      setSelected(updated);
      toast.success(
        tr(
          'Equipo de respaldo vinculado mediante préstamo temporal.',
          'Backup equipment linked via temporary loan.',
          '备用设备已通过临时借用关联。'
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al vincular respaldo.', 'Error linking backup.', '关联备用设备失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = async () => {
    if (!selected) return;
    setSubmitting(true);
    try {
      const updated = await closeMaintenanceExpedition({ expeditionId: selected.id, ...closeForm });
      await refreshAll();
      setSelected(updated);
      toast.success(
        closeForm.outcome === 'REPARADO'
          ? tr(
              'Expediente cerrado. Equipo devuelto a Disponible.',
              'Record closed. Equipment returned to Available.',
              '工单已结案，设备已恢复为可用状态。'
            )
          : tr(
              'Expediente cerrado como no reparable. Permanece en mantenimiento interior.',
              'Record closed as unrepairable. Remains in internal maintenance.',
              '工单已结案为无法修复，设备仍保持内部维修状态。'
            )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al cerrar expediente.', 'Error closing record.', '结案失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Mantenimiento Interior (M&G)', 'Internal Maintenance (M&G)', '内部维修（M&G）')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Expedientes técnicos, diagnósticos, repuestos, equipo de respaldo y cierre controlado.',
              'Technical records, diagnoses, spare parts, backup devices, and controlled closure.',
              '技术工单、故障诊断、配件记录、备用设备与规范结案。'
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
                const file = await exportMaintenanceToExcel(filtered, language, statusFilter);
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
              onClick={() => setIntakeOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {tr('Ingresar equipo', 'Admit equipment', '设备入修')}
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        {[
          { label: tr('Abiertos', 'Open', '未结案'), value: kpis.open, cls: 'text-amber-400' },
          { label: tr('Diagnóstico', 'Diagnosis', '诊断中'), value: kpis.diagnosis, cls: 'text-sky-400' },
          { label: tr('Esp. repuesto', 'Waiting parts', '待配件'), value: kpis.waitingParts, cls: 'text-orange-400' },
          { label: tr('En reparación', 'In repair', '维修中'), value: kpis.inRepair, cls: 'text-indigo-400' },
          { label: tr('En pruebas', 'In testing', '测试中'), value: kpis.inTests, cls: 'text-teal-400' },
          { label: tr('Reparados', 'Repaired', '已修复'), value: kpis.repaired, cls: 'text-emerald-400' },
          { label: tr('No reparables', 'Unrepairable', '无法修复'), value: kpis.nonRepairable, cls: 'text-rose-400' },
          { label: tr('Promedio (días)', 'Avg (days)', '平均天数'), value: kpis.avgDays ?? '—', cls: 'text-[#F1F5F9]' },
        ].map((k) => (
          <div key={k.label} className="bg-[#111C33] border border-[#334155] rounded-xl p-3">
            <div className="text-[11px] text-[#94A3B8] truncate">{k.label}</div>
            <div className={`text-xl font-bold font-mono tabular-nums mt-1 ${k.cls}`}>{k.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#334155] pb-3">
        {(
          [
            ['ABIERTOS', `${tr('Abiertos', 'Open', '未结案')} (${kpis.open})`],
            ['CERRADO', `${tr('Cerrados', 'Closed', '已结案')} (${maintenanceExpeditions.length - kpis.open})`],
            ['TODOS', `${tr('Todos', 'All', '全部')} (${maintenanceExpeditions.length})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setStatusFilter(k)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${
              statusFilter === k
                ? 'bg-[#2563EB] text-[#F1F5F9]'
                : 'bg-[#111C33] text-[#94A3B8] border border-[#334155]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={tr('Sin expedientes en esta vista', 'No records in this view', '当前视图无维修工单')}
          description={tr(
            'Ingrese un equipo para iniciar su diagnóstico, reparación o control de repuestos.',
            'Admit an equipment item to start diagnosis, repair, or parts tracking.',
            '请先登记入修设备以开始诊断、维修或配件跟踪。'
          )}
          actionLabel={canManage ? tr('Ingresar equipo a mantenimiento', 'Admit equipment to maintenance', '登记设备入修') : undefined}
          onAction={canManage ? () => setIntakeOpen(true) : undefined}
        />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-3 px-4 font-medium">{tr('Código', 'Code', '工单号')}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                  <th className="py-3 px-4 font-medium">{tr('Entregó', 'Delivered by', '送修人')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Técnico', 'Technician', '技术员')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Prioridad', 'Priority', '优先级')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Estado', 'Status', '状态')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Ingreso', 'Intake date', '入修时间')}</th>
                  <th className="py-3 px-4 font-medium text-right">{tr('Acción', 'Action', '操作')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#162442]/50">
                    <td className="py-2.5 px-4 font-mono text-amber-300 font-semibold">{exp.expeditionCode}</td>
                    <td className="py-2.5 px-4 font-mono font-bold text-[#F1F5F9]">{exp.assetConsecutive}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-mono text-[#F1F5F9]">{exp.assetSerial}</div>
                      <div className="text-[#94A3B8] truncate max-w-[180px]">{exp.brand} {exp.exactModel}</div>
                    </td>
                    <td className="py-2.5 px-4 text-[#F1F5F9]">{exp.deliveredByName}</td>
                    <td className="py-2.5 px-4 text-[#94A3B8]">{exp.assignedTechnician}</td>
                    <td className="py-2.5 px-4 font-medium text-[#F1F5F9]">{priorityLabel(exp.priority)}</td>
                    <td className="py-2.5 px-4 font-semibold text-sky-400">
                      {mntStatusLabel(exp.status)}
                      {exp.closure?.outcome ? ` (${outcomeLabel(exp.closure.outcome)})` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-[#94A3B8] tabular-nums">{formatNicaraguaDateTime(exp.intakeDate, language)}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(exp);
                          setDetailTab('DIAGNOSTICO');
                          setBackupForm((p) => ({ ...p, recipientName: exp.deliveredByName }));
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {tr('Abrir', 'Open', '打开')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Intake Modal */}
      <Modal
        open={intakeOpen}
        onClose={() => setIntakeOpen(false)}
        title={tr('Ingreso a Mantenimiento Interior', 'Internal Maintenance Intake', '设备转入内部维修')}
        maxWidth="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setIntakeOpen(false)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleIntake}
              className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting ? tr('Guardando...', 'Saving...', '保存中...') : tr('Crear expediente', 'Create record', '创建工单')}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Equipo *', 'Equipment *', '设备 *')}</label>
            <select
              value={intakeForm.assetId}
              onChange={(e) => {
                const a = activeAssets.find((x) => x.id === e.target.value);
                setIntakeForm({
                  ...intakeForm,
                  assetId: e.target.value,
                  deliveredByName: a?.assignedUser?.fullName || tr('Bodega IT', 'IT Storage', 'IT 仓库'),
                  deliveredByCedula: a?.assignedUser?.cedula || '',
                  department: a?.assignedUser?.department || 'IT',
                });
              }}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              <option value="">{tr('— Seleccione laptop —', '— Select laptop —', '— 请选择笔记本电脑 —')}</option>
              {activeAssets.filter((a) => !a.isLoaned).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.consecutiveNumber} · {a.serial} · {a.brand} {a.exactModel} ({t.status[a.primaryStatus]})
                </option>
              ))}
            </select>
          </div>
          {selectedIntakeAsset?.primaryStatus === 'ASIGNADO' && (
            <label className="sm:col-span-2 flex items-start gap-2.5 p-3 rounded-lg bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={intakeForm.releaseAssignmentIfAssigned}
                onChange={(e) => setIntakeForm({ ...intakeForm, releaseAssignmentIfAssigned: e.target.checked })}
                className="mt-0.5 accent-amber-500"
              />
              {tr(
                `El equipo está ASIGNADO a ${selectedIntakeAsset.assignedUser?.fullName}. Confirmo la recepción física y liberación de asignación para ingresar a taller.`,
                `This equipment is ASSIGNED to ${selectedIntakeAsset.assignedUser?.fullName}. I confirm physical receipt and release of assignment to enter maintenance.`,
                `该设备当前已分配给 ${selectedIntakeAsset.assignedUser?.fullName}。我确认已收回实物并解除分配以转入维修。`
              )}
            </label>
          )}
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Entregado por', 'Delivered by', '送修人')}</label>
            <input
              value={intakeForm.deliveredByName}
              onChange={(e) => setIntakeForm({ ...intakeForm, deliveredByName: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Departamento', 'Department', '部门')}</label>
            <input
              value={intakeForm.department}
              onChange={(e) => setIntakeForm({ ...intakeForm, department: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Motivo de ingreso *', 'Intake reason *', '入修原因 *')}</label>
            <input
              value={intakeForm.intakeReason}
              onChange={(e) => setIntakeForm({ ...intakeForm, intakeReason: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Prioridad', 'Priority', '优先级')}</label>
            <select
              value={intakeForm.priority}
              onChange={(e) => setIntakeForm({ ...intakeForm, priority: e.target.value as MaintenancePriority })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              <option value="BAJA">{priorityLabel('BAJA')}</option>
              <option value="MEDIA">{priorityLabel('MEDIA')}</option>
              <option value="ALTA">{priorityLabel('ALTA')}</option>
              <option value="CRITICA">{priorityLabel('CRITICA')}</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Descripción del problema *', 'Problem description *', '故障描述 *')}</label>
            <textarea
              rows={2}
              value={intakeForm.problemDescription}
              onChange={(e) => setIntakeForm({ ...intakeForm, problemDescription: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Accesorios recibidos', 'Accessories received', '随附配件')}</label>
            <input
              value={intakeForm.accessoriesReceived}
              onChange={(e) => setIntakeForm({ ...intakeForm, accessoriesReceived: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Técnico asignado', 'Assigned technician', '负责技术员')}</label>
            <input
              value={intakeForm.assignedTechnician}
              onChange={(e) => setIntakeForm({ ...intakeForm, assignedTechnician: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
        </div>
      </Modal>

      {/* Expedition Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`${tr('Expediente', 'Record', '工单')} ${selected?.expeditionCode || ''} — ${selected?.assetConsecutive || ''} (${selected?.assetSerial || ''})`}
        subtitle={
          selected
            ? `${tr('Estado', 'Status', '状态')}: ${mntStatusLabel(selected.status)} · ${tr('Problema', 'Problem', '故障')}: ${selected.problemDescription}`
            : ''
        }
        maxWidth="4xl"
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap gap-2 border-b border-[#334155] pb-3">
              {(['DIAGNOSTICO', 'REPARACION', 'RESPALDO', 'CIERRE'] as const).map((tabKey) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setDetailTab(tabKey)}
                  className={`px-3 py-1.5 font-semibold rounded-lg ${
                    detailTab === tabKey
                      ? 'bg-[#2563EB] text-[#F1F5F9]'
                      : 'bg-[#0B1324] text-[#94A3B8] border border-[#334155]'
                  }`}
                >
                  {detailTabLabel(tabKey)}
                </button>
              ))}
            </div>

            {detailTab === 'DIAGNOSTICO' && (
              <div className="space-y-4">
                {canManage && selected.status !== 'CERRADO' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0B1324] p-4 rounded-xl border border-[#334155]">
                    <input
                      placeholder={tr('Falla reportada', 'Reported failure', '报修故障')}
                      value={diagForm.reportedFailure}
                      onChange={(e) => setDiagForm({ ...diagForm, reportedFailure: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <input
                      placeholder={tr('Componentes afectados', 'Affected components', '受影响部件')}
                      value={diagForm.affectedComponents}
                      onChange={(e) => setDiagForm({ ...diagForm, affectedComponents: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <textarea
                      rows={2}
                      placeholder={tr('Diagnóstico técnico *', 'Technical diagnosis *', '技术诊断 *')}
                      value={diagForm.technicalDiagnosis}
                      onChange={(e) => setDiagForm({ ...diagForm, technicalDiagnosis: e.target.value })}
                      className="sm:col-span-2 rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <select
                      value={diagForm.newStatus}
                      onChange={(e) => setDiagForm({ ...diagForm, newStatus: e.target.value as MaintenanceStatus })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    >
                      <option value="EN_DIAGNOSTICO">{mntStatusLabel('EN_DIAGNOSTICO')}</option>
                      <option value="PENDIENTE_REPUESTO">{mntStatusLabel('PENDIENTE_REPUESTO')}</option>
                      <option value="EN_REPARACION">{mntStatusLabel('EN_REPARACION')}</option>
                      <option value="EN_PRUEBAS">{mntStatusLabel('EN_PRUEBAS')}</option>
                    </select>
                    <button
                      type="button"
                      disabled={submitting || !diagForm.technicalDiagnosis.trim()}
                      onClick={handleAddDiagnosis}
                      className="px-4 py-2 bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] font-medium rounded-lg disabled:opacity-50"
                    >
                      {tr('Guardar diagnóstico', 'Save diagnosis', '保存诊断')}
                    </button>
                  </div>
                )}
                <div className="space-y-2">
                  {selected.diagnoses.map((d) => (
                    <div key={d.id} className="p-3 rounded-lg bg-[#0B1324] border border-[#334155] space-y-1">
                      <div className="font-semibold text-[#F1F5F9]">{d.technicalDiagnosis}</div>
                      <div className="text-[#94A3B8]">
                        {tr('Afectados', 'Affected', '涉及部件')}: {d.affectedComponents || '—'} · {d.technician.fullName} · {formatNicaraguaDateTime(d.timestamp, language)}
                      </div>
                    </div>
                  ))}
                  {selected.diagnoses.length === 0 && (
                    <p className="text-[#94A3B8]">{tr('Sin diagnósticos aún.', 'No diagnoses yet.', '暂无诊断记录。')}</p>
                  )}
                </div>
              </div>
            )}

            {detailTab === 'REPARACION' && (
              <div className="space-y-4">
                {canManage && selected.status !== 'CERRADO' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#0B1324] p-4 rounded-xl border border-[#334155]">
                    <input
                      placeholder={tr('Trabajo realizado *', 'Work performed *', '已完成工作 *')}
                      value={repairForm.workPerformed}
                      onChange={(e) => setRepairForm({ ...repairForm, workPerformed: e.target.value })}
                      className="sm:col-span-3 rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <input
                      placeholder={tr('Repuesto utilizado', 'Part used', '使用配件')}
                      value={repairForm.partUsed}
                      onChange={(e) => setRepairForm({ ...repairForm, partUsed: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <input
                      placeholder={tr('N° de parte', 'Part number', '配件编号')}
                      value={repairForm.partNumber}
                      onChange={(e) => setRepairForm({ ...repairForm, partNumber: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <input
                      placeholder={tr('Costo (opcional)', 'Cost (optional)', '费用（选填）')}
                      value={repairForm.cost}
                      onChange={(e) => setRepairForm({ ...repairForm, cost: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <select
                      value={repairForm.newStatus}
                      onChange={(e) => setRepairForm({ ...repairForm, newStatus: e.target.value as MaintenanceStatus })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    >
                      <option value="EN_REPARACION">{mntStatusLabel('EN_REPARACION')}</option>
                      <option value="PENDIENTE_REPUESTO">{mntStatusLabel('PENDIENTE_REPUESTO')}</option>
                      <option value="EN_PRUEBAS">{mntStatusLabel('EN_PRUEBAS')}</option>
                    </select>
                    <button
                      type="button"
                      disabled={submitting || !repairForm.workPerformed.trim()}
                      onClick={handleAddRepair}
                      className="sm:col-span-2 px-4 py-2 bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] font-medium rounded-lg disabled:opacity-50"
                    >
                      {tr('Registrar reparación / repuesto', 'Register repair / part', '登记维修 / 配件')}
                    </button>
                  </div>
                )}
                <div className="space-y-2">
                  {selected.repairs.map((r) => (
                    <div key={r.id} className="p-3 rounded-lg bg-[#0B1324] border border-[#334155] flex justify-between gap-3">
                      <div>
                        <div className="font-semibold text-[#F1F5F9]">{r.workPerformed}</div>
                        <div className="text-[#94A3B8]">
                          {tr('Repuesto', 'Part', '配件')}: {r.partUsed || '—'} {r.partNumber ? `(${r.partNumber})` : ''} · {r.technician.fullName}
                        </div>
                      </div>
                      <span className="font-mono text-[#94A3B8] shrink-0">{r.cost || '—'}</span>
                    </div>
                  ))}
                  {selected.repairs.length === 0 && (
                    <p className="text-[#94A3B8]">{tr('Sin intervenciones registradas.', 'No repairs registered.', '暂无维修记录。')}</p>
                  )}
                </div>
              </div>
            )}

            {detailTab === 'RESPALDO' && (
              <div className="space-y-4">
                {selected.backupEquipment ? (
                  <div className="p-4 rounded-xl bg-sky-950/30 border border-sky-500/40 space-y-1">
                    <div className="flex items-center gap-2 font-semibold text-sky-300">
                      <Wrench className="w-4 h-4" />
                      {tr('Respaldo vinculado', 'Linked backup', '已关联备用设备')}: {selected.backupEquipment.backupConsecutive} ({selected.backupEquipment.backupSerial})
                    </div>
                    <div className="text-[#F1F5F9]">{tr('Entregado a', 'Handed to', '领用人')}: {selected.backupEquipment.recipientName}</div>
                    <div className="text-[#94A3B8]">{tr('Devolución prevista', 'Expected return', '预计归还')}: {selected.backupEquipment.expectedReturnDate}</div>
                  </div>
                ) : canManage && selected.status !== 'CERRADO' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0B1324] p-4 rounded-xl border border-[#334155]">
                    <select
                      value={backupForm.backupAssetId}
                      onChange={(e) => setBackupForm({ ...backupForm, backupAssetId: e.target.value })}
                      className="sm:col-span-2 rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    >
                      <option value="">{tr('— Seleccione laptop de respaldo disponible —', '— Select available backup laptop —', '— 请选择可用备用笔记本 —')}</option>
                      {availableBackups.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.consecutiveNumber} · {a.serial} · {a.brand} {a.exactModel}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder={tr('Nombre de quien recibe', 'Recipient name', '领用人姓名')}
                      value={backupForm.recipientName}
                      onChange={(e) => setBackupForm({ ...backupForm, recipientName: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <input
                      type="date"
                      value={backupForm.expectedReturnDate}
                      onChange={(e) => setBackupForm({ ...backupForm, expectedReturnDate: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <button
                      type="button"
                      disabled={submitting || !backupForm.backupAssetId}
                      onClick={handleLinkBackup}
                      className="sm:col-span-2 px-4 py-2 bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] font-medium rounded-lg disabled:opacity-50"
                    >
                      {tr('Vincular préstamo de respaldo', 'Link backup loan', '关联备用借用')}
                    </button>
                  </div>
                ) : (
                  <p className="text-[#94A3B8]">{tr('Sin equipo de respaldo vinculado.', 'No backup equipment linked.', '未关联备用设备。')}</p>
                )}
              </div>
            )}

            {detailTab === 'CIERRE' && (
              <div className="space-y-4">
                {selected.closure ? (
                  <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 space-y-1">
                    <div className="font-semibold text-emerald-300">
                      {tr('Expediente cerrado', 'Record closed', '工单已结案')} — {outcomeLabel(selected.closure.outcome)}
                    </div>
                    <div className="text-[#F1F5F9]">{tr('Diagnóstico final', 'Final diagnosis', '最终诊断')}: {selected.closure.finalDiagnosis}</div>
                    <div className="text-[#F1F5F9]">{tr('Resultado pruebas', 'Test result', '测试结果')}: {selected.closure.testResult}</div>
                    <div className="text-[#94A3B8]">
                      {tr('Cerrado por', 'Closed by', '结案人')} {selected.closure.closedBy.fullName} · {formatNicaraguaDateTime(selected.closure.closedAt, language)}
                    </div>
                  </div>
                ) : canManage ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0B1324] p-4 rounded-xl border border-[#334155]">
                    <div>
                      <label className="block text-[#94A3B8] mb-1">{tr('Resultado final', 'Final outcome', '最终结果')}</label>
                      <select
                        value={closeForm.outcome}
                        onChange={(e) => setCloseForm({ ...closeForm, outcome: e.target.value as 'REPARADO' | 'NO_REPARABLE' })}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      >
                        <option value="REPARADO">{tr('Reparado (Pasa a Disponible)', 'Repaired (Moves to Available)', '已修复（恢复为可用）')}</option>
                        <option value="NO_REPARABLE">{tr('No reparable (Permanece en Mantenimiento)', 'Unrepairable (Stays in Maintenance)', '无法修复（保持维修状态）')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">{tr('Estado físico final *', 'Final physical condition *', '最终外观状态 *')}</label>
                      <input
                        value={closeForm.finalPhysicalCondition}
                        onChange={(e) => setCloseForm({ ...closeForm, finalPhysicalCondition: e.target.value })}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      />
                    </div>
                    <textarea
                      rows={2}
                      placeholder={tr('Diagnóstico final *', 'Final diagnosis *', '最终诊断 *')}
                      value={closeForm.finalDiagnosis}
                      onChange={(e) => setCloseForm({ ...closeForm, finalDiagnosis: e.target.value })}
                      className="sm:col-span-2 rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <input
                      placeholder={tr('Resumen de reparación', 'Repair summary', '维修总结')}
                      value={closeForm.repairSummary}
                      onChange={(e) => setCloseForm({ ...closeForm, repairSummary: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <input
                      placeholder={tr('Resultado de pruebas *', 'Test result *', '测试结果 *')}
                      value={closeForm.testResult}
                      onChange={(e) => setCloseForm({ ...closeForm, testResult: e.target.value })}
                      className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleClose}
                      className="sm:col-span-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-[#F1F5F9] font-medium rounded-lg"
                    >
                      {tr('Cerrar expediente definitivamente', 'Close record permanently', '确认结案')}
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
