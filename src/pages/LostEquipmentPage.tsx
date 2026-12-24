import { useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { AlertOctagon, CheckCircle2, Download, Eye, Plus } from 'lucide-react';
import type { PrimaryStatus } from '../types';
import type { IncidentRecord, IncidentStatus } from '../types/extended';
import {
  addIncidentFollowUp,
  recoverLostEquipment,
  reportLostEquipment,
} from '../services/incidentService';
import { exportIncidentsToExcel } from '../services/excelExportService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

const INCIDENT_STATUSES: IncidentStatus[] = [
  'REPORTADA',
  'EN_INVESTIGACION',
  'PENDIENTE_DOCUMENTACION',
  'EN_SEGUIMIENTO',
  'RECUPERADA',
  'CERRADA',
];

export default function LostEquipmentPage() {
  const { activeAssets, incidents, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const canReport = hasRole(['SUPER_ADMIN', 'IT', 'RRHH']);
  const canRecover = hasRole(['SUPER_ADMIN', 'IT']);

  const incidentStatusLabel = (st: IncidentStatus) => {
    switch (st) {
      case 'REPORTADA':
        return tr('REPORTADA', 'REPORTED', '已上报');
      case 'EN_INVESTIGACION':
        return tr('EN INVESTIGACIÓN', 'INVESTIGATING', '调查中');
      case 'PENDIENTE_DOCUMENTACION':
        return tr('PENDIENTE DOCUMENTACIÓN', 'PENDING DOCS', '待补材料');
      case 'EN_SEGUIMIENTO':
        return tr('EN SEGUIMIENTO', 'FOLLOW-UP', '跟进中');
      case 'RECUPERADA':
        return tr('RECUPERADA', 'RECOVERED', '已找回');
      case 'CERRADA':
        return tr('CERRADA', 'CLOSED', '已关闭');
    }
  };

  const [statusFilter, setStatusFilter] = useState<'ACTIVAS' | 'RECUPERADA' | 'TODAS'>('ACTIVAS');
  const [reportOpen, setReportOpen] = useState(false);
  const [selected, setSelected] = useState<IncidentRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [reportForm, setReportForm] = useState({
    assetId: '',
    reportedByName: '',
    reason: '',
    lastKnownLocation: '',
    circumstances: '',
    policeReportNumber: '',
    authorityReported: '',
    relatedContacts: '',
    observations: '',
  });

  const [followForm, setFollowForm] = useState({
    status: 'EN_INVESTIGACION' as IncidentStatus,
    description: '',
    result: '',
    nextAction: '',
    observations: '',
  });

  const [recoverForm, setRecoverForm] = useState({
    recoveredByName: '',
    physicalCondition: 'Bueno / Funcional',
    accessoriesReceived: 'Cargador',
    resultingStatus: 'MANTENIMIENTO_INTERIOR' as PrimaryStatus,
    notes: '',
  });

  const reportableAssets = useMemo(
    () => activeAssets.filter((a) => !a.isLost),
    [activeAssets]
  );

  const lostWithoutIncident = useMemo(
    () =>
      activeAssets.filter(
        (a) =>
          a.isLost &&
          !incidents.some((i) => i.assetId === a.id && !['RECUPERADA', 'CERRADA'].includes(i.status))
      ),
    [activeAssets, incidents]
  );

  const filtered = useMemo(() => {
    if (statusFilter === 'TODAS') return incidents;
    if (statusFilter === 'RECUPERADA') {
      return incidents.filter((i) => ['RECUPERADA', 'CERRADA'].includes(i.status));
    }
    return incidents.filter((i) => !['RECUPERADA', 'CERRADA'].includes(i.status));
  }, [incidents, statusFilter]);

  const handleReport = async () => {
    setSubmitting(true);
    try {
      await reportLostEquipment(reportForm);
      await refreshAll();
      toast.success(
        tr(
          'Pérdida reportada. Indicador de pérdida activado sin alterar el estado principal.',
          'Loss reported. Lost indicator enabled without altering the primary status.',
          '已提交报失，已开启遗失标识且未更改主要状态。'
        )
      );
      setReportOpen(false);
      setReportForm({
        assetId: '',
        reportedByName: '',
        reason: '',
        lastKnownLocation: '',
        circumstances: '',
        policeReportNumber: '',
        authorityReported: '',
        relatedContacts: '',
        observations: '',
      });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al reportar pérdida.', 'Error reporting loss.', '报失失败。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFollowUp = async () => {
    if (!selected || !followForm.description.trim()) {
      toast.error(tr('Describa el avance del seguimiento.', 'Describe the follow-up update.', '请填写跟进进展。'));
      return;
    }
    setSubmitting(true);
    try {
      const updated = await addIncidentFollowUp({ incidentId: selected.id, ...followForm });
      await refreshAll();
      setSelected(updated);
      toast.success(tr('Actualización agregada a la línea de tiempo.', 'Update added to timeline.', '已将进展添加至时间线。'));
      setFollowForm({
        status: updated.status,
        description: '',
        result: '',
        nextAction: '',
        observations: '',
      });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al registrar seguimiento.', 'Error recording follow-up.', '记录跟进失败。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecover = async () => {
    if (!selected || !recoverForm.recoveredByName.trim()) {
      toast.error(tr('Indique quién entregó o recuperó el equipo.', 'Enter who returned or recovered the asset.', '请填写交回或找回设备的人员。'));
      return;
    }
    setSubmitting(true);
    try {
      const updated = await recoverLostEquipment({ incidentId: selected.id, ...recoverForm });
      await refreshAll();
      setSelected(updated);
      toast.success(
        tr(
          `Equipo recuperado. Indicador de pérdida desactivado; estado: ${t.status[recoverForm.resultingStatus]}.`,
          `Asset recovered. Lost indicator disabled; status: ${t.status[recoverForm.resultingStatus]}.`,
          `设备已找回，已关闭遗失标识；当前状态：${t.status[recoverForm.resultingStatus]}。`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al registrar recuperación.', 'Error recording recovery.', '登记找回失败。')
      );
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
              {tr('Equipos Perdidos e Incidencias', 'Lost Equipment and Incidents', '遗失设备与异常事件')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Expedientes de extravío y seguimiento cronológico. Se gestiona mediante el indicador independiente de pérdida.',
              'Loss case files and chronological tracking. Managed through the independent lost indicator.',
              '管理遗失档案及时间线跟进，通过独立的“遗失”标识进行标记。'
            )}
          </p>
        </div>
        {canReport && (
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-rose-600 hover:bg-rose-500 text-[#F1F5F9] rounded-lg"
          >
            <Plus className="w-4 h-4" />
            {tr('Reportar pérdida', 'Report loss', '上报遗失')}
          </button>
        )}
      </div>

      {lostWithoutIncident.length > 0 && (
        <div className="bg-rose-950/25 border border-rose-500/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-rose-300">
            <AlertOctagon className="w-4 h-4 shrink-0" />
            <span>
              {tr(
                `Hay ${lostWithoutIncident.length} equipo(s) importados con indicador Perdida que aún no tienen expediente de incidencia formal.`,
                `There are ${lostWithoutIncident.length} imported asset(s) flagged as Lost without a formal incident file yet.`,
                `共有 ${lostWithoutIncident.length} 台导入设备标记为遗失，但尚未建立正式异常档案。`
              )}
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[#334155] pb-3">
        {(
          [
            [
              'ACTIVAS',
              tr(
                `Incidencias activas (${incidents.filter((i) => !['RECUPERADA', 'CERRADA'].includes(i.status)).length})`,
                `Active incidents (${incidents.filter((i) => !['RECUPERADA', 'CERRADA'].includes(i.status)).length})`,
                `进行中（${incidents.filter((i) => !['RECUPERADA', 'CERRADA'].includes(i.status)).length}）`
              ),
            ],
            [
              'RECUPERADA',
              tr(
                `Recuperadas / Cerradas (${incidents.filter((i) => ['RECUPERADA', 'CERRADA'].includes(i.status)).length})`,
                `Recovered / Closed (${incidents.filter((i) => ['RECUPERADA', 'CERRADA'].includes(i.status)).length})`,
                `已找回 / 已关闭（${incidents.filter((i) => ['RECUPERADA', 'CERRADA'].includes(i.status)).length}）`
              ),
            ],
            ['TODAS', tr(`Todas (${incidents.length})`, `All (${incidents.length})`, `全部（${incidents.length}）`)],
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
          title={tr('Sin expedientes de incidencia', 'No incident files', '暂无异常档案')}
          description={tr(
            'No existen reportes de pérdida que coincidan con la vista actual.',
            'No loss reports match the current view.',
            '当前视图下没有匹配的报失记录。'
          )}
          actionLabel={canReport ? tr('Reportar pérdida', 'Report loss', '上报遗失') : undefined}
          onAction={canReport ? () => setReportOpen(true) : undefined}
        />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-3 px-4 font-medium">{tr('Código', 'Code', '编号')}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                  <th className="py-3 px-4 font-medium">{tr('Reporta', 'Reported by', '报失人')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Última ubicación', 'Last location', '最后位置')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Denuncia', 'Police report', '报警编号')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Estado expediente', 'Case status', '档案状态')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Fecha reporte', 'Reported date', '上报日期')}</th>
                  <th className="py-3 px-4 font-medium text-right">{tr('Acción', 'Action', '操作')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {filtered.map((inc) => (
                  <tr key={inc.id} className="hover:bg-[#162442]/50">
                    <td className="py-2.5 px-4 font-mono text-rose-400 font-semibold">{inc.incidentCode}</td>
                    <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{inc.assetConsecutive}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-mono text-[#F1F5F9]">{inc.assetSerial}</div>
                      <div className="text-[#94A3B8] truncate max-w-[180px]">{inc.brand} {inc.exactModel}</div>
                    </td>
                    <td className="py-2.5 px-4 text-[#F1F5F9]">{inc.reportedByName}</td>
                    <td className="py-2.5 px-4 text-[#94A3B8]">{inc.lastKnownLocation || '—'}</td>
                    <td className="py-2.5 px-4 font-mono text-[#94A3B8]">{inc.policeReportNumber || '—'}</td>
                    <td className="py-2.5 px-4 font-semibold text-amber-300">{incidentStatusLabel(inc.status)}</td>
                    <td className="py-2.5 px-4 text-[#94A3B8] tabular-nums">{formatNicaraguaDateTime(inc.reportedAt, language)}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(inc);
                          setFollowForm((p) => ({ ...p, status: inc.status }));
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {tr('Ver expediente', 'View file', '查看档案')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Report Lost Modal */}
      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title={tr('Reportar Equipo Perdido / Extraviado', 'Report Lost / Missing Equipment', '上报设备遗失')}
        maxWidth="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleReport}
              className="px-4 py-2 text-sm font-medium bg-rose-600 hover:bg-rose-500 text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting ? tr('Registrando...', 'Submitting...', '提交中...') : tr('Confirmar reporte', 'Confirm report', '确认上报')}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Equipo *', 'Asset *', '设备 *')}</label>
            <select
              value={reportForm.assetId}
              onChange={(e) => setReportForm({ ...reportForm, assetId: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              <option value="">{tr('— Seleccione laptop —', '— Select laptop —', '— 请选择笔记本 —')}</option>
              {reportableAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.consecutiveNumber} · {a.serial} · {a.assignedUser?.fullName || t.status[a.primaryStatus]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Persona que reporta *', 'Reported by *', '报失人 *')}</label>
            <input
              value={reportForm.reportedByName}
              onChange={(e) => setReportForm({ ...reportForm, reportedByName: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Última ubicación conocida', 'Last known location', '最后已知位置')}</label>
            <input
              value={reportForm.lastKnownLocation}
              onChange={(e) => setReportForm({ ...reportForm, lastKnownLocation: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Motivo / descripción de la pérdida *', 'Reason / loss description *', '遗失原因 / 说明 *')}</label>
            <input
              value={reportForm.reason}
              onChange={(e) => setReportForm({ ...reportForm, reason: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Circunstancias del incidente *', 'Incident circumstances *', '事件经过 *')}</label>
            <textarea
              rows={2}
              value={reportForm.circumstances}
              onChange={(e) => setReportForm({ ...reportForm, circumstances: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('N° de denuncia (opcional)', 'Police report # (optional)', '报警回执号（可选）')}</label>
            <input
              value={reportForm.policeReportNumber}
              onChange={(e) => setReportForm({ ...reportForm, policeReportNumber: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm font-mono text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Autoridad / entidad', 'Authority / agency', '受理机构')}</label>
            <input
              value={reportForm.authorityReported}
              onChange={(e) => setReportForm({ ...reportForm, authorityReported: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Observaciones', 'Observations', '备注')}</label>
            <textarea
              rows={2}
              value={reportForm.observations}
              onChange={(e) => setReportForm({ ...reportForm, observations: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
        </div>
      </Modal>

      {/* Incident Detail / Timeline / Recovery Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={tr(
          `Expediente ${selected?.incidentCode || ''} — #${selected?.assetConsecutive || ''} (${selected?.assetSerial || ''})`,
          `Case ${selected?.incidentCode || ''} — #${selected?.assetConsecutive || ''} (${selected?.assetSerial || ''})`,
          `档案 ${selected?.incidentCode || ''} — #${selected?.assetConsecutive || ''}（${selected?.assetSerial || ''}）`
        )}
        subtitle={
          selected
            ? `${tr('Estado', 'Status', '状态')}: ${incidentStatusLabel(selected.status)} · ${tr('Estado previo', 'Previous status', '原状态')}: ${t.status[selected.previousPrimaryStatus]}`
            : ''
        }
        maxWidth="4xl"
      >
        {selected && (
          <div className="space-y-6 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-[#0B1324] border border-[#334155]">
              <div><span className="text-[#94A3B8]">{tr('Colaborador previo:', 'Previous employee:', '原使用人：')}</span> <span className="text-[#F1F5F9]">{selected.previousAssignedName || tr('Sin asignar', 'Unassigned', '未分配')}</span></div>
              <div><span className="text-[#94A3B8]">{tr('Reportó:', 'Reported by:', '报失人：')}</span> <span className="text-[#F1F5F9]">{selected.reportedByName}</span></div>
              <div className="sm:col-span-2"><span className="text-[#94A3B8]">{tr('Motivo:', 'Reason:', '原因：')}</span> <span className="text-[#F1F5F9]">{selected.reason}</span></div>
              <div className="sm:col-span-2"><span className="text-[#94A3B8]">{tr('Circunstancias:', 'Circumstances:', '经过：')}</span> <span className="text-[#F1F5F9]">{selected.circumstances}</span></div>
            </div>

            {selected.recovery && (
              <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 space-y-1">
                <div className="flex items-center gap-2 font-semibold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  {tr(
                    `Equipo recuperado el ${formatNicaraguaDateTime(selected.recovery.recoveredAt, language)}`,
                    `Asset recovered on ${formatNicaraguaDateTime(selected.recovery.recoveredAt, language)}`,
                    `设备已于 ${formatNicaraguaDateTime(selected.recovery.recoveredAt, language)} 找回`
                  )}
                </div>
                <div className="text-[#F1F5F9]">
                  {tr('Entregó:', 'Returned by:', '交回人：')} {selected.recovery.recoveredByName} · {tr('Recibió:', 'Received by:', '接收人：')} {selected.recovery.receivedBy.fullName}
                </div>
                <div className="text-[#94A3B8]">
                  {tr('Estado físico:', 'Physical condition:', '外观状况：')} {selected.recovery.physicalCondition} · {tr('Estado asignado:', 'Assigned status:', '新状态：')} {t.status[selected.recovery.resultingStatus]}
                </div>
              </div>
            )}

            {/* Follow-up form */}
            {canReport && !['RECUPERADA', 'CERRADA'].includes(selected.status) && (
              <div className="p-4 rounded-xl bg-[#0B1324] border border-[#334155] space-y-3">
                <h3 className="font-semibold text-[#F1F5F9]">{tr('Agregar actualización de seguimiento', 'Add follow-up update', '添加跟进进展')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={followForm.status}
                    onChange={(e) => setFollowForm({ ...followForm, status: e.target.value as IncidentStatus })}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  >
                    {INCIDENT_STATUSES.filter((s) => s !== 'RECUPERADA').map((s) => (
                      <option key={s} value={s}>{incidentStatusLabel(s)}</option>
                    ))}
                  </select>
                  <input
                    placeholder={tr('Próxima acción prevista', 'Planned next action', '下一步计划')}
                    value={followForm.nextAction}
                    onChange={(e) => setFollowForm({ ...followForm, nextAction: e.target.value })}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                  <textarea
                    rows={2}
                    placeholder={tr('Descripción del avance *', 'Progress description *', '进展说明 *')}
                    value={followForm.description}
                    onChange={(e) => setFollowForm({ ...followForm, description: e.target.value })}
                    className="sm:col-span-2 rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleFollowUp}
                  className="px-4 py-2 bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] font-medium rounded-lg"
                >
                  {tr('Agregar a línea de tiempo', 'Add to timeline', '添加到时间线')}
                </button>
              </div>
            )}

            {/* Recovery form */}
            {canRecover && !['RECUPERADA', 'CERRADA'].includes(selected.status) && (
              <div className="p-4 rounded-xl bg-emerald-950/15 border border-emerald-500/30 space-y-3">
                <h3 className="font-semibold text-emerald-300">{tr('Registrar recuperación física del equipo', 'Record physical recovery', '登记设备找回')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    placeholder={tr('Quién entregó / recuperó *', 'Who returned / recovered *', '交回 / 找回人 *')}
                    value={recoverForm.recoveredByName}
                    onChange={(e) => setRecoverForm({ ...recoverForm, recoveredByName: e.target.value })}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                  <select
                    value={recoverForm.resultingStatus}
                    onChange={(e) => setRecoverForm({ ...recoverForm, resultingStatus: e.target.value as PrimaryStatus })}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  >
                    <option value="MANTENIMIENTO_INTERIOR">{t.status.MANTENIMIENTO_INTERIOR} ({tr('recomendado revisión', 'inspection recommended', '建议先检修')})</option>
                    <option value="DISPONIBLE">{t.status.DISPONIBLE}</option>
                    <option value="ASIGNADO">{t.status.ASIGNADO}</option>
                  </select>
                  <input
                    placeholder={tr('Estado físico recibido', 'Physical condition received', '收回时外观状况')}
                    value={recoverForm.physicalCondition}
                    onChange={(e) => setRecoverForm({ ...recoverForm, physicalCondition: e.target.value })}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                  <input
                    placeholder={tr('Accesorios recibidos', 'Accessories received', '收回配件')}
                    value={recoverForm.accessoriesReceived}
                    onChange={(e) => setRecoverForm({ ...recoverForm, accessoriesReceived: e.target.value })}
                    className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                  />
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRecover}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-[#F1F5F9] font-medium rounded-lg"
                >
                  {tr('Confirmar recuperación', 'Confirm recovery', '确认找回')}
                </button>
              </div>
            )}

            {/* Timeline */}
            <div className="space-y-2">
              <h3 className="font-semibold text-[#F1F5F9]">
                {tr(`Línea de tiempo (${selected.timeline.length})`, `Timeline (${selected.timeline.length})`, `时间线（${selected.timeline.length}）`)}
              </h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {selected.timeline.map((ev) => (
                  <div key={ev.id} className="p-3 rounded-lg bg-[#0B1324] border border-[#334155]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F1F5F9]">{incidentStatusLabel(ev.status)}</span>
                      <span className="text-[#94A3B8] font-mono">{formatNicaraguaDateTime(ev.timestamp, language)}</span>
                    </div>
                    <p className="text-[#F1F5F9] mt-1">{ev.description}</p>
                    <p className="text-[#94A3B8] mt-0.5">
                      {ev.actor.fullName} {ev.nextAction ? `· ${tr('Próxima acción:', 'Next action:', '下一步：')} ${ev.nextAction}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
