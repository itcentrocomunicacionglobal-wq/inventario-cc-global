import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, Wrench } from 'lucide-react';
import type {
  LaptopAsset,
  MaintenanceStatus,
  WarrantyProcessStatus,
} from '../../types';
import {
  addMaintenanceDiagnosis,
  intakeToMaintenance,
  linkBackupLoanToExpedition,
  removeMaintenanceStatus,
  updateMaintenanceExpeditionStatus,
} from '../../services/maintenanceService';
import {
  finishWarrantyWithOptionalBackupReturn,
  startWarrantyWithOptionalBackup,
  updateWarrantyStatus,
} from '../../services/warrantyService';
import {
  formatNicaraguaDateTime,
  getCurrentManaguaDateTimeLocal,
  getNicaraguaISODate,
} from '../../services/clockService';
import { useInventory } from '../../contexts/InventoryContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { Modal } from '../ui/Modal';
import { PrimaryStatusLabel } from '../ui/StatusText';

interface MGModalProps {
  open: boolean;
  onClose: () => void;
  assetId: string | null;
  initialTab?: 'MANTENIMIENTO' | 'GARANTIA';
}

const MAINTENANCE_STAGE_OPTIONS: MaintenanceStatus[] = [
  'RECIBIDO',
  'EN_DIAGNOSTICO',
  'EN_REPARACION',
  'PENDIENTE_REPUESTO',
  'EN_PRUEBAS',
  'REPARADO',
];

const WARRANTY_FOLLOWUP_OPTIONS: WarrantyProcessStatus[] = [
  'ACTIVA',
  'RECLAMO_ABIERTO',
  'ENVIADA_PROVEEDOR',
  'EN_REPARACION',
  'DEVUELTA',
];

export function MGModal({
  open,
  onClose,
  assetId,
  initialTab = 'MANTENIMIENTO',
}: MGModalProps) {
  const { activeAssets, maintenanceExpeditions, warranties, loans, refreshAll } = useInventory();
  const { session } = useAuth();
  const toast = useToast();
  const { language, t, tr } = useLanguage();

  const mntStatusLabel = (st: MaintenanceStatus | string) => {
    switch (st) {
      case 'RECIBIDO':
        return tr('Recibido', 'Received', '已接收');
      case 'EN_DIAGNOSTICO':
        return tr('En diagnóstico', 'In diagnosis', '诊断中');
      case 'EN_REPARACION':
        return tr('En reparación', 'In repair', '维修中');
      case 'PENDIENTE_REPUESTO':
        return tr('Pendiente de repuesto', 'Awaiting part', '等待备件');
      case 'EN_PRUEBAS':
        return tr('En pruebas', 'In testing', '测试中');
      case 'REPARADO':
        return tr('Reparado', 'Repaired', '已修复');
      case 'NO_REPARABLE':
        return tr('No reparable', 'Unrepairable', '无法修复');
      case 'CERRADO':
        return tr('Cerrado', 'Closed', '已关闭');
      default:
        return st;
    }
  };

  const warStatusLabel = (st: WarrantyProcessStatus | string) => {
    switch (st) {
      case 'ACTIVA':
        return tr('Activa', 'Active', '有效');
      case 'RECLAMO_ABIERTO':
        return tr('Reclamo abierto', 'Claim open', '已提交理赔');
      case 'ENVIADA_PROVEEDOR':
        return tr('Enviada al proveedor', 'Sent to vendor', '已寄送供应商');
      case 'EN_REPARACION':
        return tr('En reparación', 'In repair', '维修中');
      case 'DEVUELTA':
        return tr('Devuelta', 'Returned', '已返回');
      case 'CERRADA':
        return tr('Cerrada', 'Closed', '已关闭');
      case 'VENCIDA':
        return tr('Vencida', 'Expired', '已过期');
      default:
        return st;
    }
  };

  const [tab, setTab] = useState<'MANTENIMIENTO' | 'GARANTIA'>(initialTab);
  const [submitting, setSubmitting] = useState(false);

  // Maintenance intake state
  const [mntForm, setMntForm] = useState({
    intakeReason: '',
    diagnosis: '',
    intakeDateTime: getCurrentManaguaDateTimeLocal(),
    accessoriesReceived: 'Cargador',
    evidenceNote: '',
    observations: '',
    backupAssetId: '',
    releaseAssignment: false,
  });

  // Maintenance internal workflow update
  const [stageForm, setStageForm] = useState({
    newStatus: 'EN_DIAGNOSTICO' as MaintenanceStatus,
    note: '',
  });

  // Maintenance removal ("Quitar mantenimiento") state
  const [confirmRemoveMnt, setConfirmRemoveMnt] = useState(false);
  const [closeMntForm, setCloseMntForm] = useState({
    finalDiagnosis: '',
    repairSummary: '',
    closedAt: getCurrentManaguaDateTimeLocal(),
    testResult: 'Pruebas aprobadas',
    finalPhysicalCondition: 'Funcional / Disponible',
  });

  // Warranty intake state
  const [warForm, setWarForm] = useState({
    failureReason: '',
    provider: '',
    caseNumber: '',
    sentDateTime: getCurrentManaguaDateTimeLocal(),
    observations: '',
    backupAssetId: '',
    backupBorrowerName: '',
    backupExpectedReturnDate: getNicaraguaISODate(),
  });

  // Warranty follow-up state
  const [warFollowup, setWarFollowup] = useState({
    newStatus: 'ENVIADA_PROVEEDOR' as WarrantyProcessStatus,
    note: '',
  });

  // Warranty finish state
  const [finishWarForm, setFinishWarForm] = useState({
    resolutionDiagnosis: '',
    completedDateTime: getCurrentManaguaDateTimeLocal(),
    returnBackupLoan: true,
    notes: '',
  });

  // Locked strictly to the row's asset ID passed when opening M & G
  const selectedAsset: LaptopAsset | null = useMemo(
    () => (assetId ? activeAssets.find((a) => a.id === assetId) || null : null),
    [activeAssets, assetId]
  );

  const openExpedition = useMemo(
    () =>
      selectedAsset
        ? maintenanceExpeditions.find(
            (e) => e.assetId === selectedAsset.id && e.status !== 'CERRADO'
          ) || null
        : null,
    [maintenanceExpeditions, selectedAsset]
  );

  const closedExpeditions = useMemo(
    () =>
      selectedAsset
        ? maintenanceExpeditions.filter(
            (e) => e.assetId === selectedAsset.id && e.status === 'CERRADO'
          )
        : [],
    [maintenanceExpeditions, selectedAsset]
  );

  const assetWarranties = useMemo(
    () =>
      selectedAsset ? warranties.filter((w) => w.assetId === selectedAsset.id) : [],
    [warranties, selectedAsset]
  );

  const activeWarrantyRecord = useMemo(
    () =>
      assetWarranties.find((w) => !['CERRADA', 'VENCIDA'].includes(w.processStatus)) || null,
    [assetWarranties]
  );

  const linkedWarrantyLoan = useMemo(() => {
    if (!selectedAsset) return null;
    const activeWarId = selectedAsset.warrantyDetails?.activeWarrantyId || activeWarrantyRecord?.id;
    return (
      loans.find(
        (l) =>
          l.status === 'ACTIVO' &&
          (l.titularSerial === selectedAsset.serial ||
            (activeWarId && l.warrantyId === activeWarId))
      ) || null
    );
  }, [loans, selectedAsset, activeWarrantyRecord]);

  const availableBackups = useMemo(
    () =>
      activeAssets.filter(
        (a) =>
          a.primaryStatus === 'DISPONIBLE' &&
          !a.isLoaned &&
          !a.isLost &&
          a.id !== selectedAsset?.id
      ),
    [activeAssets, selectedAsset]
  );

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setConfirmRemoveMnt(false);
    const nowLocal = getCurrentManaguaDateTimeLocal();
    setMntForm({
      intakeReason: '',
      diagnosis: '',
      intakeDateTime: nowLocal,
      accessoriesReceived: 'Cargador',
      evidenceNote: '',
      observations: '',
      backupAssetId: '',
      releaseAssignment: false,
    });
    setWarForm({
      failureReason: '',
      provider: '',
      caseNumber: '',
      sentDateTime: nowLocal,
      observations: '',
      backupAssetId: '',
      backupBorrowerName: selectedAsset?.assignedUser?.fullName || '',
      backupExpectedReturnDate: getNicaraguaISODate(),
    });
    setCloseMntForm({
      finalDiagnosis: '',
      repairSummary: '',
      closedAt: nowLocal,
      testResult: 'Pruebas aprobadas',
      finalPhysicalCondition: 'Funcional / Disponible',
    });
    setFinishWarForm({
      resolutionDiagnosis: '',
      completedDateTime: nowLocal,
      returnBackupLoan: true,
      notes: '',
    });
  }, [open, assetId, initialTab]);

  useEffect(() => {
    if (openExpedition) {
      setStageForm({
        newStatus: openExpedition.status === 'CERRADO' ? 'EN_DIAGNOSTICO' : openExpedition.status,
        note: '',
      });
    }
  }, [openExpedition?.id, openExpedition?.status]);

  useEffect(() => {
    if (activeWarrantyRecord) {
      setWarFollowup({
        newStatus: activeWarrantyRecord.processStatus,
        note: '',
      });
    }
  }, [activeWarrantyRecord?.id, activeWarrantyRecord?.processStatus]);

  const handleMaintenanceIntake = async () => {
    if (!selectedAsset) return;
    if (!mntForm.intakeReason.trim()) {
      toast.error(tr(
        'El motivo de ingreso es obligatorio.',
        'The intake reason is required.',
        '必须填写送修原因。'
      ));
      return;
    }
    setSubmitting(true);
    try {
      const obsCombined = [
        mntForm.observations.trim(),
        mntForm.evidenceNote.trim() ? `Evidencia: ${mntForm.evidenceNote.trim()}` : '',
        `Fecha ingreso registrada: ${mntForm.intakeDateTime}`,
      ]
        .filter(Boolean)
        .join(' · ');

      const exp = await intakeToMaintenance({
        assetId: selectedAsset.id,
        deliveredByName: selectedAsset.assignedUser?.fullName || 'Bodega IT',
        deliveredByCedula: selectedAsset.assignedUser?.cedula,
        department: selectedAsset.assignedUser?.department || 'IT',
        intakeReason: mntForm.intakeReason.trim(),
        problemDescription: mntForm.diagnosis.trim(),
        physicalConditionOnIntake: 'En revisión / taller interior',
        accessoriesReceived: mntForm.accessoriesReceived,
        assignedTechnician: session?.fullName || 'IT',
        priority: 'MEDIA',
        observations: obsCombined,
        releaseAssignmentIfAssigned: mntForm.releaseAssignment,
      });

      if (mntForm.diagnosis.trim()) {
        await addMaintenanceDiagnosis({
          expeditionId: exp.id,
          reportedFailure: mntForm.intakeReason.trim(),
          technicalDiagnosis: mntForm.diagnosis.trim(),
          affectedComponents: '',
          testsPerformed: 'Evaluación inicial M & G',
          testResults: 'Pendiente reparación',
          recommendation: mntForm.observations || 'Reparación interna',
          newStatus: 'EN_DIAGNOSTICO',
        });
      }

      if (mntForm.backupAssetId) {
        await linkBackupLoanToExpedition({
          expeditionId: exp.id,
          backupAssetId: mntForm.backupAssetId,
          recipientName: selectedAsset.assignedUser?.fullName || 'Respaldo M & G',
          expectedReturnDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
          notes: `Respaldo vinculado desde M & G (${exp.expeditionCode}).`,
        });
      }

      await refreshAll();
      toast.success(
        tr(
          `Equipo ${selectedAsset.consecutiveNumber} en mantenimiento interior (${exp.expeditionCode}).`,
          `Device ${selectedAsset.consecutiveNumber} in internal maintenance (${exp.expeditionCode}).`,
          `设备 ${selectedAsset.consecutiveNumber} 已在内部维修中（${exp.expeditionCode}）。`
        )
      );
      setMntForm((prev) => ({ ...prev, intakeReason: '', diagnosis: '', observations: '', evidenceNote: '', backupAssetId: '' }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al ingresar a mantenimiento.', 'Error entering maintenance.', '转入维修失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateMaintenanceStage = async () => {
    if (!openExpedition) return;
    setSubmitting(true);
    try {
      await updateMaintenanceExpeditionStatus({
        expeditionId: openExpedition.id,
        newStatus: stageForm.newStatus,
        note: stageForm.note,
      });
      await refreshAll();
      toast.success(tr(
        `Expediente ${openExpedition.expeditionCode} actualizado a ${mntStatusLabel(stageForm.newStatus)}.`,
        `Case ${openExpedition.expeditionCode} updated to ${mntStatusLabel(stageForm.newStatus)}.`,
        `工单 ${openExpedition.expeditionCode} 已更新为 ${mntStatusLabel(stageForm.newStatus)}。`
      ));
      setStageForm((prev) => ({ ...prev, note: '' }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo actualizar el estado interno.', 'Could not update internal status.', '无法更新内部状态。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseAndReturnAvailable = async () => {
    if (!selectedAsset) return;
    if (!closeMntForm.repairSummary.trim()) {
      toast.error(tr(
        'Indique el resultado de la reparación o revisión antes de quitar mantenimiento.',
        'Enter the repair or inspection result before removing maintenance.',
        '取消维修状态前请填写维修或检查结果。'
      ));
      return;
    }
    setSubmitting(true);
    try {
      const { expedition } = await removeMaintenanceStatus({
        assetId: selectedAsset.id,
        expeditionId: openExpedition?.id,
        repairResult: closeMntForm.repairSummary.trim(),
        finalDiagnosis: closeMntForm.finalDiagnosis.trim(),
        closedAt: closeMntForm.closedAt,
        notes: `Mantenimiento retirado desde M & G por ${session?.fullName || 'IT'}.`,
      });
      await refreshAll();
      setConfirmRemoveMnt(false);
      setCloseMntForm((prev) => ({ ...prev, finalDiagnosis: '', repairSummary: '' }));
      toast.success(
        tr(
          `Mantenimiento retirado (${expedition.expeditionCode}). Equipo ${selectedAsset.consecutiveNumber} ahora está Disponible.`,
          `Maintenance removed (${expedition.expeditionCode}). Device ${selectedAsset.consecutiveNumber} is now Available.`,
          `已取消维修状态（${expedition.expeditionCode}）。设备 ${selectedAsset.consecutiveNumber} 现为可用状态。`
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al retirar mantenimiento.', 'Error removing maintenance.', '取消维修状态失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartWarranty = async () => {
    if (!selectedAsset) return;
    if (!warForm.failureReason.trim()) {
      toast.error(tr(
        'El motivo o falla obligatoria de garantía debe completarse.',
        'The required warranty reason or failure must be completed.',
        '必须填写保修原因或故障描述。'
      ));
      return;
    }
    setSubmitting(true);
    try {
      const obsCombined = [
        warForm.observations.trim(),
        `Envío: ${warForm.sentDateTime}`,
        `Responsable: ${session?.fullName || 'IT'}`,
      ]
        .filter(Boolean)
        .join(' · ');

      await startWarrantyWithOptionalBackup({
        assetId: selectedAsset.id,
        failureReason: warForm.failureReason,
        provider: warForm.provider,
        caseNumber: warForm.caseNumber,
        observations: obsCombined,
        backupAssetId: warForm.backupAssetId || undefined,
        backupBorrowerName: warForm.backupBorrowerName || undefined,
        backupExpectedReturnDate: warForm.backupExpectedReturnDate || undefined,
      });
      await refreshAll();
      toast.success(
        warForm.backupAssetId
          ? tr(
              'Garantía activada y laptop de respaldo prestada (respaldo conserva estado Disponible).',
              'Warranty activated and backup laptop loaned (backup remains Available).',
              '保修已启用并已借出备用笔记本（备用机保持可用状态）。'
            )
          : tr(
              'Garantía activada sin modificar el estado principal del equipo.',
              'Warranty activated without changing the device primary status.',
              '保修已启用，未更改设备的主状态。'
            )
      );
      setWarForm((prev) => ({
        ...prev,
        failureReason: '',
        provider: '',
        caseNumber: '',
        observations: '',
        backupAssetId: '',
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo activar la garantía.', 'Could not activate warranty.', '无法启用保修。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleWarrantyFollowup = async () => {
    if (!activeWarrantyRecord) return;
    setSubmitting(true);
    try {
      await updateWarrantyStatus({
        warrantyId: activeWarrantyRecord.id,
        newStatus: warFollowup.newStatus,
        note: warFollowup.note || `Seguimiento desde M & G por ${session?.fullName || 'IT'}.`,
      });
      await refreshAll();
      toast.success(tr(
        `Seguimiento de garantía actualizado a ${warStatusLabel(warFollowup.newStatus)}.`,
        `Warranty follow-up updated to ${warStatusLabel(warFollowup.newStatus)}.`,
        `保修跟进状态已更新为 ${warStatusLabel(warFollowup.newStatus)}。`
      ));
      setWarFollowup((prev) => ({ ...prev, note: '' }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al actualizar seguimiento.', 'Error updating follow-up.', '更新跟进失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishWarranty = async () => {
    if (!selectedAsset) return;
    if (!finishWarForm.resolutionDiagnosis.trim()) {
      toast.error(tr(
        'Ingrese la resolución recibida del proveedor.',
        'Enter the resolution received from the vendor.',
        '请输入供应商返回的解决方案。'
      ));
      return;
    }
    setSubmitting(true);
    try {
      await finishWarrantyWithOptionalBackupReturn({
        assetId: selectedAsset.id,
        resolutionDiagnosis: finishWarForm.resolutionDiagnosis.trim(),
        returnBackupLoan: finishWarForm.returnBackupLoan,
        notes: `${finishWarForm.notes.trim() ? `${finishWarForm.notes.trim()} · ` : ''}Finalizada: ${finishWarForm.completedDateTime} · Responsable: ${session?.fullName || 'IT'}`,
      });
      await refreshAll();
      toast.success(tr(
        'Garantía cerrada, indicador desactivado e historial conservado.',
        'Warranty closed, indicator cleared, and history preserved.',
        '保修已关闭，标识已取消并保留历史记录。'
      ));
      setFinishWarForm((prev) => ({ ...prev, resolutionDiagnosis: '', notes: '' }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo cerrar la garantía.', 'Could not close warranty.', '无法关闭保修。'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr('M & G — Mantenimiento y Garantía', 'M & G — Maintenance & Warranty', 'M & G — 维修与保修')}
      subtitle={tr(
        'Operación vinculada exclusivamente al equipo seleccionado. No se modifica nada hasta confirmar.',
        'Operation linked exclusively to the selected device. Nothing changes until confirmed.',
        '操作仅关联当前所选设备，确认前不会修改任何数据。'
      )}
      maxWidth="4xl"
    >
      {!selectedAsset ? (
        <div className="p-6 text-center text-xs text-[#94A3B8]">
          {tr(
            'No se pudo identificar el equipo seleccionado. Cierre este modal e intente nuevamente desde la fila del equipo en Inventario General.',
            'Could not identify the selected device. Close this dialog and try again from the device row in General Inventory.',
            '无法识别所选设备。请关闭此窗口，并从总库存列表中的对应行重新打开。'
          )}
        </div>
      ) : (
        <div className="space-y-4 text-xs">
          {/* Locked Asset Header */}
          <div className="rounded-xl bg-[#0B1324] border border-[#334155] p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 items-center">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8] flex items-center gap-1">
                <Lock className="w-3 h-3 text-[#3B82F6]" /> {t.inventory.cols.serial}
              </div>
              <div className="font-mono font-bold text-[#F1F5F9] mt-0.5 break-all">
                {selectedAsset.serial}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">{t.inventory.cols.consecutive}</div>
              <div className="font-mono font-bold text-[#3B82F6] mt-0.5">
                {String(selectedAsset.consecutiveNumber).padStart(3, '0')}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">{tr('Marca', 'Brand', '品牌')}</div>
              <div className="font-semibold text-[#F1F5F9] mt-0.5">{selectedAsset.brand}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">{t.inventory.cols.model}</div>
              <div className="text-[#F1F5F9] mt-0.5 truncate" title={selectedAsset.exactModel}>
                {selectedAsset.exactModel}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">{tr('Estado principal', 'Primary status', '主状态')}</div>
              <div className="mt-0.5">
                <PrimaryStatusLabel status={selectedAsset.primaryStatus} />
              </div>
            </div>
          </div>

          {/* Two Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-[#334155] pb-2.5">
            <button
              type="button"
              onClick={() => setTab('MANTENIMIENTO')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-semibold transition-colors ${
                tab === 'MANTENIMIENTO'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#0B1324] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              {tr('Mantenimiento interior', 'Internal maintenance', '内部维修')}
            </button>
            <button
              type="button"
              onClick={() => setTab('GARANTIA')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-semibold transition-colors ${
                tab === 'GARANTIA'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#0B1324] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {tr('Garantía de fábrica / proveedor', 'Factory / vendor warranty', '原厂/供应商保修')}
            </button>
          </div>

          {tab === 'MANTENIMIENTO' ? (
            <div className="space-y-4">
              {openExpedition ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-amber-300">
                        {tr('Expediente abierto', 'Open case', '当前工单')}: {openExpedition.expeditionCode} · {tr('Etapa interna', 'Internal stage', '内部阶段')}: {mntStatusLabel(openExpedition.status)}
                      </div>
                      <span className="text-[11px] text-[#94A3B8] tabular-nums">
                        {tr('Ingreso', 'Intake', '接收时间')}: {formatNicaraguaDateTime(openExpedition.intakeDate, language)}
                      </span>
                    </div>
                    <div className="text-[#F1F5F9]">
                      <span className="text-[#94A3B8]">{tr('Motivo de ingreso', 'Intake reason', '送修原因')}:</span>{' '}
                      {openExpedition.intakeReason}
                    </div>
                    {(openExpedition.diagnoses[0]?.technicalDiagnosis || openExpedition.problemDescription) && (
                      <div className="text-[#F1F5F9]">
                        <span className="text-[#94A3B8]">{tr('Diagnóstico', 'Diagnosis', '诊断')}:</span>{' '}
                        {openExpedition.diagnoses[0]?.technicalDiagnosis || openExpedition.problemDescription}
                      </div>
                    )}
                    <div className="text-[#94A3B8]">
                      {tr('Responsable', 'Responsible', '负责人')}: {openExpedition.assignedTechnician} · {tr('Accesorios', 'Accessories', '附件')}: {openExpedition.accessoriesReceived || '—'}
                    </div>

                    {/* Update internal workflow stage */}
                    <div className="pt-3 border-t border-amber-500/30 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <select
                        value={stageForm.newStatus}
                        onChange={(e) =>
                          setStageForm({ ...stageForm, newStatus: e.target.value as MaintenanceStatus })
                        }
                        aria-label={tr('Estado interno del expediente', 'Internal case status', '工单内部状态')}
                        className="rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      >
                        {MAINTENANCE_STAGE_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {mntStatusLabel(st)}
                          </option>
                        ))}
                      </select>
                      <input
                        value={stageForm.note}
                        onChange={(e) => setStageForm({ ...stageForm, note: e.target.value })}
                        placeholder={tr('Nota o avance técnico...', 'Technical note or update...', '技术备注或进展...')}
                        className="rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      />
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleUpdateMaintenanceStage}
                        className="px-3 py-2 rounded-lg bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] font-semibold"
                      >
                        {tr('Actualizar etapa interna', 'Update internal stage', '更新内部阶段')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedAsset.primaryStatus === 'MANTENIMIENTO_INTERIOR' && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3.5 text-amber-200 space-y-1">
                      <div className="font-semibold text-amber-300">
                        {tr('Motivo pendiente de registrar', 'Reason pending registration', '送修原因待登记')}
                      </div>
                      <p className="text-[11px] text-amber-100/80">
                        {tr(
                          'Este equipo se encuentra en mantenimiento interior sin motivo ni diagnóstico registrado. Puede documentar el motivo real abajo o retirar el estado de mantenimiento.',
                          'This device is in internal maintenance with no recorded reason or diagnosis. You can document the actual reason below or remove the maintenance status.',
                          '该设备处于内部维修中，但尚未登记原因或诊断。您可以在下方补录实际原因，或直接取消维修状态。'
                        )}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0B1324] p-4 rounded-xl border border-[#334155]">
                    {selectedAsset.primaryStatus === 'ASIGNADO' && (
                      <label className="sm:col-span-2 flex items-start gap-2 p-2.5 rounded-lg bg-amber-950/30 border border-amber-500/40 text-amber-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={mntForm.releaseAssignment}
                          onChange={(e) =>
                            setMntForm({ ...mntForm, releaseAssignment: e.target.checked })
                          }
                          className="mt-0.5 accent-amber-500"
                        />
                        {tr(
                          `El equipo está asignado a ${selectedAsset.assignedUser?.fullName}. Confirmo la recepción física y liberación de asignación para ingresar a mantenimiento interior.`,
                          `This device is assigned to ${selectedAsset.assignedUser?.fullName}. I confirm physical receipt and assignment release to move it into internal maintenance.`,
                          `该设备已分配给 ${selectedAsset.assignedUser?.fullName}。确认已收回实物并解除分配以转入内部维修。`
                        )}
                      </label>
                    )}
                    <div>
                      <label className="block text-[#94A3B8] mb-1">{tr('Motivo de ingreso *', 'Intake reason *', '送修原因 *')}</label>
                      <input
                        value={mntForm.intakeReason}
                        onChange={(e) => setMntForm({ ...mntForm, intakeReason: e.target.value })}
                        placeholder={tr('Describa el motivo del ingreso...', 'Describe the intake reason...', '请输入送修原因...')}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">{tr('Fecha y hora (Managua)', 'Date and time (Managua)', '日期与时间（马那瓜）')}</label>
                      <input
                        type="datetime-local"
                        value={mntForm.intakeDateTime}
                        onChange={(e) => setMntForm({ ...mntForm, intakeDateTime: e.target.value })}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[#94A3B8] mb-1">{tr('Diagnóstico inicial (opcional)', 'Initial diagnosis (optional)', '初始诊断（可选）')}</label>
                      <textarea
                        rows={2}
                        value={mntForm.diagnosis}
                        onChange={(e) => setMntForm({ ...mntForm, diagnosis: e.target.value })}
                        placeholder={tr(
                          'Si ya se realizó revisión técnica, detalle el diagnóstico...',
                          'If technical inspection was performed, enter the diagnosis...',
                          '如已完成技术检查，请填写诊断说明...'
                        )}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">{tr('Accesorios recibidos', 'Accessories received', '随附配件')}</label>
                      <input
                        value={mntForm.accessoriesReceived}
                        onChange={(e) => setMntForm({ ...mntForm, accessoriesReceived: e.target.value })}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">{tr('Responsable', 'Responsible', '负责人')}</label>
                      <input
                        readOnly
                        value={session?.fullName || 'IT'}
                        className="w-full rounded-lg bg-[#111C33]/60 border border-[#334155] px-3 py-2 text-[#94A3B8]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">
                        {tr('Equipo de prueba o respaldo (opcional)', 'Test or backup device (optional)', '测试或备用设备（可选）')}
                      </label>
                      <select
                        value={mntForm.backupAssetId}
                        onChange={(e) => setMntForm({ ...mntForm, backupAssetId: e.target.value })}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      >
                        <option value="">{tr('— Sin respaldo —', '— No backup —', '— 无备用设备 —')}</option>
                        {availableBackups.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.consecutiveNumber} · {b.serial} ({b.brand})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">{tr('Evidencias disponibles / referencia', 'Available evidence / reference', '现有凭证 / 参考编号')}</label>
                      <input
                        value={mntForm.evidenceNote}
                        onChange={(e) => setMntForm({ ...mntForm, evidenceNote: e.target.value })}
                        placeholder={tr('Ej. Foto física, ticket interno...', 'e.g. Physical photo, internal ticket...', '例如：实物照片、内部工单...')}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[#94A3B8] mb-1">{tr('Observaciones', 'Notes', '备注')}</label>
                      <input
                        value={mntForm.observations}
                        onChange={(e) => setMntForm({ ...mntForm, observations: e.target.value })}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleMaintenanceIntake}
                        className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold disabled:opacity-50"
                      >
                        {selectedAsset.primaryStatus === 'MANTENIMIENTO_INTERIOR'
                          ? tr('Registrar motivo de mantenimiento', 'Record maintenance reason', '登记维修原因')
                          : tr('Confirmar ingreso a mantenimiento interior', 'Confirm intake to internal maintenance', '确认转入内部维修')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Remove Maintenance ("Quitar mantenimiento") — available whenever primaryStatus === 'MANTENIMIENTO_INTERIOR' */}
              {selectedAsset.primaryStatus === 'MANTENIMIENTO_INTERIOR' && (
                <div className="bg-[#0B1324] border border-emerald-500/40 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      {tr('Quitar mantenimiento (devolver a Disponible)', 'Remove maintenance (return to Available)', '取消维修状态（恢复为可用）')}
                    </div>
                    {!confirmRemoveMnt && (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveMnt(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {tr('Quitar mantenimiento', 'Remove maintenance', '取消维修状态')}
                      </button>
                    )}
                  </div>

                  {confirmRemoveMnt && (
                    <div className="space-y-3 pt-2 border-t border-emerald-500/25">
                      <p className="text-[11px] text-[#94A3B8]">
                        {tr(
                          'Al confirmar, el equipo pasará a estado Disponible, se retirará la ficha activa de mantenimiento y se conservará todo el historial.',
                          'Upon confirmation, the device will return to Available status, the active maintenance card will be cleared, and full history will be preserved.',
                          '确认后，设备将恢复为可用状态，移除当前维修信息卡并保留完整历史记录。'
                        )}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <textarea
                          rows={2}
                          placeholder={tr('Resultado de la reparación o revisión *', 'Repair or inspection result *', '维修或检查结果 *')}
                          value={closeMntForm.repairSummary}
                          onChange={(e) =>
                            setCloseMntForm({ ...closeMntForm, repairSummary: e.target.value })
                          }
                          className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                        />
                        <textarea
                          rows={2}
                          placeholder={tr('Diagnóstico final (opcional)', 'Final diagnosis (optional)', '最终诊断（可选）')}
                          value={closeMntForm.finalDiagnosis}
                          onChange={(e) =>
                            setCloseMntForm({ ...closeMntForm, finalDiagnosis: e.target.value })
                          }
                          className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                        />
                        <div>
                          <label className="block text-[#94A3B8] mb-1">{tr('Fecha y hora de cierre', 'Closure date and time', '关闭日期与时间')}</label>
                          <input
                            type="datetime-local"
                            value={closeMntForm.closedAt}
                            onChange={(e) =>
                              setCloseMntForm({ ...closeMntForm, closedAt: e.target.value })
                            }
                            className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                          />
                        </div>
                        <div>
                          <label className="block text-[#94A3B8] mb-1">{tr('Responsable', 'Responsible', '负责人')}</label>
                          <input
                            readOnly
                            value={session?.fullName || 'IT'}
                            className="w-full rounded-lg bg-[#111C33]/60 border border-[#334155] px-3 py-2 text-[#94A3B8]"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveMnt(false)}
                          className="px-3.5 py-1.5 rounded-lg border border-[#334155] text-[#94A3B8] hover:bg-[#162442]"
                        >
                          {t.common.cancel}
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={handleCloseAndReturnAvailable}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {tr('Confirmar y pasar a Disponible', 'Confirm & move to Available', '确认并转为可用')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {closedExpeditions.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <div className="font-semibold text-[#94A3B8]">
                    {tr('Expedientes anteriores conservados', 'Previous preserved cases', '历史维修记录')} ({closedExpeditions.length})
                  </div>
                  {closedExpeditions.map((exp) => (
                    <div
                      key={exp.id}
                      className="p-2.5 rounded-lg bg-[#0B1324] border border-[#334155] flex justify-between gap-2"
                    >
                      <span>
                        <strong className="text-[#F1F5F9] font-mono">{exp.expeditionCode}</strong> ·{' '}
                        {mntStatusLabel(exp.closure?.outcome || exp.status)} — {exp.closure?.finalDiagnosis || exp.problemDescription}
                      </span>
                      <span className="text-[#94A3B8] tabular-nums shrink-0">
                        {formatNicaraguaDateTime(exp.updatedAt, language)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-indigo-500/40 bg-indigo-950/20 px-3 py-2 text-indigo-200">
                {tr(
                  'La garantía usa un indicador independiente y nunca modifica el estado principal del equipo. Al vincular una laptop de respaldo disponible, esta conserva su estado Disponible y queda marcada en préstamo.',
                  'Warranty uses an independent indicator and never changes the device primary status. When linking an available backup laptop, it stays Available and is marked as loaned.',
                  '保修使用独立标识，绝不会改变设备的主状态。关联可用备用笔记本时，备用机仍保持可用状态并标记为已借出。'
                )}
              </div>

              {selectedAsset.isWarranty ? (
                <div className="space-y-4">
                  <div className="bg-[#0B1324] border border-indigo-500/40 rounded-xl p-4 space-y-3">
                    <div className="font-semibold text-indigo-300">
                      {tr('Garantía activa', 'Active warranty', '有效保修')} — {selectedAsset.warrantyDetails?.provider || tr('Proveedor', 'Vendor', '供应商')}
                    </div>
                    {linkedWarrantyLoan && (
                      <div className="text-[11px] text-sky-300 font-mono">
                        {tr('Respaldo vinculado', 'Linked backup', '已关联备用机')}: {linkedWarrantyLoan.assetConsecutive} · {linkedWarrantyLoan.assetSerial} ({linkedWarrantyLoan.borrowerName})
                      </div>
                    )}
                    {activeWarrantyRecord && (
                      <div className="pt-2 border-t border-[#334155] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <select
                          value={warFollowup.newStatus}
                          onChange={(e) =>
                            setWarFollowup({
                              ...warFollowup,
                              newStatus: e.target.value as WarrantyProcessStatus,
                            })
                          }
                          aria-label={tr('Estado de seguimiento de garantía', 'Warranty follow-up status', '保修跟进状态')}
                          className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                        >
                          {WARRANTY_FOLLOWUP_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {warStatusLabel(st)}
                            </option>
                          ))}
                        </select>
                        <input
                          value={warFollowup.note}
                          onChange={(e) =>
                            setWarFollowup({ ...warFollowup, note: e.target.value })
                          }
                          placeholder={tr('Actualización o nota de seguimiento...', 'Follow-up update or note...', '跟进更新或备注...')}
                          className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                        />
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={handleWarrantyFollowup}
                          className="px-3 py-2 rounded-lg bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] font-semibold"
                        >
                          {tr('Guardar seguimiento', 'Save follow-up', '保存跟进')}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Finish Warranty */}
                  <div className="bg-[#0B1324] border border-emerald-500/40 rounded-xl p-4 space-y-3">
                    <div className="font-semibold text-emerald-400">{tr('Cerrar garantía', 'Close warranty', '关闭保修')}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[#94A3B8] mb-1">
                          {tr('Resolución recibida *', 'Resolution received *', '收到的处理结果 *')}
                        </label>
                        <textarea
                          rows={2}
                          value={finishWarForm.resolutionDiagnosis}
                          onChange={(e) =>
                            setFinishWarForm({
                              ...finishWarForm,
                              resolutionDiagnosis: e.target.value,
                            })
                          }
                          className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[#94A3B8] mb-1">{tr('Fecha de finalización', 'Completion date', '完成日期')}</label>
                        <input
                          type="datetime-local"
                          value={finishWarForm.completedDateTime}
                          onChange={(e) =>
                            setFinishWarForm({
                              ...finishWarForm,
                              completedDateTime: e.target.value,
                            })
                          }
                          className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[#94A3B8] mb-1">{tr('Observaciones', 'Notes', '备注')}</label>
                        <input
                          value={finishWarForm.notes}
                          onChange={(e) =>
                            setFinishWarForm({ ...finishWarForm, notes: e.target.value })
                          }
                          className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                        />
                      </div>
                    </div>
                    {linkedWarrantyLoan && (
                      <label className="flex items-center gap-2 text-[#F1F5F9] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={finishWarForm.returnBackupLoan}
                          onChange={(e) =>
                            setFinishWarForm({
                              ...finishWarForm,
                              returnBackupLoan: e.target.checked,
                            })
                          }
                          className="accent-emerald-500"
                        />
                        {tr(
                          `Registrar también la devolución del equipo de respaldo (${linkedWarrantyLoan.assetSerial})`,
                          `Also record return of the backup device (${linkedWarrantyLoan.assetSerial})`,
                          `同时登记备用设备归还（${linkedWarrantyLoan.assetSerial}）`
                        )}
                      </label>
                    )}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleFinishWarranty}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                      >
                        {tr('Finalizar y desactivar garantía', 'Finish and clear warranty', '完成并解除保修')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0B1324] p-4 rounded-xl border border-[#334155]">
                  <div className="sm:col-span-2">
                    <label className="block text-[#94A3B8] mb-1">{tr('Motivo o falla obligatoria *', 'Required reason or failure *', '必填保修原因或故障 *')}</label>
                    <textarea
                      rows={2}
                      value={warForm.failureReason}
                      onChange={(e) => setWarForm({ ...warForm, failureReason: e.target.value })}
                      className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#94A3B8] mb-1">
                      {tr('Proveedor o centro de servicio (opcional)', 'Vendor or service center (optional)', '供应商或服务中心（可选）')}
                    </label>
                    <input
                      value={warForm.provider}
                      onChange={(e) => setWarForm({ ...warForm, provider: e.target.value })}
                      placeholder={tr('Ej. Dell, Lenovo, HP...', 'e.g. Dell, Lenovo, HP...', '例如：Dell、Lenovo、HP...')}
                      className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#94A3B8] mb-1">{tr('Referencia del caso', 'Case reference', '工单参考号')}</label>
                    <input
                      value={warForm.caseNumber}
                      onChange={(e) => setWarForm({ ...warForm, caseNumber: e.target.value })}
                      className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#94A3B8] mb-1">{tr('Fecha y hora de envío', 'Dispatch date and time', '寄送日期与时间')}</label>
                    <input
                      type="datetime-local"
                      value={warForm.sentDateTime}
                      onChange={(e) => setWarForm({ ...warForm, sentDateTime: e.target.value })}
                      className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#94A3B8] mb-1">{tr('Responsable', 'Responsible', '负责人')}</label>
                    <input
                      readOnly
                      value={session?.fullName || 'IT'}
                      className="w-full rounded-lg bg-[#111C33]/60 border border-[#334155] px-3 py-2 text-[#94A3B8]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#94A3B8] mb-1">
                      {tr('Laptop de respaldo disponible (opcional)', 'Available backup laptop (optional)', '可用备用笔记本（可选）')}
                    </label>
                    <select
                      value={warForm.backupAssetId}
                      onChange={(e) =>
                        setWarForm({
                          ...warForm,
                          backupAssetId: e.target.value,
                          backupBorrowerName:
                            warForm.backupBorrowerName || selectedAsset.assignedUser?.fullName || '',
                        })
                      }
                      className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    >
                      <option value="">{tr('— Sin laptop de respaldo —', '— No backup laptop —', '— 无备用笔记本 —')}</option>
                      {availableBackups.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.consecutiveNumber} · {b.serial} ({b.brand})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#94A3B8] mb-1">{tr('Prestatario del respaldo', 'Backup borrower', '备用机借用人')}</label>
                    <input
                      disabled={!warForm.backupAssetId}
                      value={warForm.backupBorrowerName}
                      onChange={(e) =>
                        setWarForm({ ...warForm, backupBorrowerName: e.target.value })
                      }
                      className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9] disabled:opacity-40"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[#94A3B8] mb-1">{tr('Observaciones', 'Notes', '备注')}</label>
                    <input
                      value={warForm.observations}
                      onChange={(e) => setWarForm({ ...warForm, observations: e.target.value })}
                      className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleStartWarranty}
                      className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold disabled:opacity-50"
                    >
                      {warForm.backupAssetId
                        ? tr('Confirmar garantía y vincular respaldo', 'Confirm warranty and link backup', '确认保修并关联备用机')
                        : tr('Confirmar garantía', 'Confirm warranty', '确认保修')}
                    </button>
                  </div>
                </div>
              )}

              {assetWarranties.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <div className="font-semibold text-[#94A3B8]">
                    {tr('Historial de garantías', 'Warranty history', '保修历史')} ({assetWarranties.length})
                  </div>
                  {assetWarranties.map((w) => (
                    <div
                      key={w.id}
                      className="p-2.5 rounded-lg bg-[#0B1324] border border-[#334155] flex justify-between gap-2"
                    >
                      <span>
                        <strong className="text-[#F1F5F9]">{w.provider}</strong> · {warStatusLabel(w.processStatus)} ({w.claims.length} {tr('recl.', 'claims', '次理赔')})
                      </span>
                      <span className="text-[#94A3B8] tabular-nums">
                        {formatNicaraguaDateTime(w.updatedAt, language)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
