import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { Crown, Download, Plus, PowerOff } from 'lucide-react';
import type { LaptopAsset } from '../types';
import type { LeaderHistoryRecord } from '../types/extended';
import { listLeaderHistory, setAssetLeaderStatus } from '../services/leaderAndDocService';
import { exportLeadersToExcel } from '../services/excelExportService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { PrimaryStatusLabel } from '../components/ui/StatusText';

export default function LeadersPage() {
  const { activeAssets, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const canManage = hasRole(['SUPER_ADMIN', 'RRHH']);

  const [tab, setTab] = useState<'ACTIVOS' | 'HISTORIAL'>('ACTIVOS');
  const [history, setHistory] = useState<LeaderHistoryRecord[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [targetAsset, setTargetAsset] = useState<LaptopAsset | null>(null);
  const [targetFlag, setTargetFlag] = useState<boolean>(true);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadHistory = async () => {
    try {
      setHistory(await listLeaderHistory());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const leaderAssets = useMemo(
    () => activeAssets.filter((a) => a.isLeader),
    [activeAssets]
  );

  const nonLeaderAssigned = useMemo(
    () => activeAssets.filter((a) => !a.isLeader && a.primaryStatus === 'ASIGNADO'),
    [activeAssets]
  );

  const handleConfirm = async () => {
    if (!targetAsset || !reason.trim()) {
      toast.error(
        tr(
          'Seleccione el equipo e indique el motivo.',
          'Select an asset and provide a reason.',
          '请选择设备并填写原因。'
        )
      );
      return;
    }
    setSubmitting(true);
    try {
      await setAssetLeaderStatus({
        assetId: targetAsset.id,
        isLeader: targetFlag,
        reason,
      });
      await refreshAll();
      await loadHistory();
      toast.success(
        targetFlag
          ? tr('Equipo marcado con indicador de Líder.', 'Asset marked with Leader indicator.', '已为设备开启组长/主管标记。')
          : tr('Indicador de Líder desactivado.', 'Leader indicator removed.', '已关闭组长/主管标记。')
      );
      setModalOpen(false);
      setTargetAsset(null);
      setReason('');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('No se pudo actualizar condición de líder.', 'Could not update leader status.', '无法更新组长/主管状态。')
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
              {tr('Gestión de Líderes', 'Leaders Management', '组长/主管管理')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Control del indicador de Líder (催收组长, 培训组长, 副组长, Gerente de Cobranza) administrado por RRHH y Super Admin.',
              'Management of the Leader indicator (催收组长, 培训组长, 副组长, Collections Manager) administered by HR and Super Admin.',
              '由人事与超级管理员维护组长/主管标识（催收组长、培训组长、副组长、催收经理）。'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting || (leaderAssets.length === 0 && history.length === 0)}
            onClick={async () => {
              setExporting(true);
              try {
                const file = await exportLeadersToExcel(leaderAssets, history, language);
                toast.success(tr(`Excel generado: ${file} (${leaderAssets.length} líderes).`, `Excel generated: ${file} (${leaderAssets.length} leaders).`, `已生成 Excel：${file}（${leaderAssets.length} 条主管设备）。`));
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
              onClick={() => {
                setTargetAsset(null);
                setTargetFlag(true);
                setReason('');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {tr('Marcar equipo como Líder', 'Mark asset as Leader', '标记为组长/主管设备')}
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2 border-b border-[#334155] pb-3">
        <button
          type="button"
          onClick={() => setTab('ACTIVOS')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-lg ${
            tab === 'ACTIVOS'
              ? 'bg-[#2563EB] text-[#F1F5F9]'
              : 'bg-[#111C33] text-[#94A3B8] border border-[#334155]'
          }`}
        >
          {tr(
            `Equipos de líderes (${leaderAssets.length})`,
            `Leader assets (${leaderAssets.length})`,
            `组长/主管设备（${leaderAssets.length}）`
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('HISTORIAL')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-lg ${
            tab === 'HISTORIAL'
              ? 'bg-[#2563EB] text-[#F1F5F9]'
              : 'bg-[#111C33] text-[#94A3B8] border border-[#334155]'
          }`}
        >
          {tr(
            `Historial de cambios (${history.length})`,
            `Change history (${history.length})`,
            `变更历史（${history.length}）`
          )}
        </button>
      </div>

      {tab === 'ACTIVOS' ? (
        leaderAssets.length === 0 ? (
          <EmptyState
            title={tr('Sin equipos marcados como Líder', 'No assets marked as Leader', '暂无组长/主管设备')}
            description={tr(
              'Importe la base Rouji o marque manualmente los equipos asignados a líderes de operación.',
              'Import the Rouji base file or manually mark assets assigned to operations leaders.',
              '请导入 Rouji 基础表，或手动标记分配给运营组长/主管的设备。'
            )}
          />
        ) : (
          <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                  <tr>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                    <th className="py-3 px-4 font-medium">{tr('Modelo', 'Model', '型号')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Colaborador / Líder', 'Employee / Leader', '员工 / 组长')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Departamento / Rol', 'Department / Role', '部门 / 职位')}</th>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.status}</th>
                    <th className="py-3 px-4 font-medium text-right">{tr('Acción', 'Action', '操作')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334155]/60">
                  {leaderAssets.map((a) => (
                    <tr key={a.id} className="hover:bg-[#162442]/50">
                      <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{a.consecutiveNumber}</td>
                      <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{a.serial}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8] max-w-[200px] truncate">{a.brand} {a.exactModel}</td>
                      <td className="py-2.5 px-4 text-[#F1F5F9] font-medium inline-flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5 text-amber-300" />
                        {a.assignedUser?.fullName || tr('Sin asignar', 'Unassigned', '未分配')}
                      </td>
                      <td className="py-2.5 px-4 text-[#94A3B8]">{a.assignedUser?.department || '—'}</td>
                      <td className="py-2.5 px-4"><PrimaryStatusLabel status={a.primaryStatus} /></td>
                      <td className="py-2.5 px-4 text-right">
                        {canManage ? (
                          <button
                            type="button"
                            onClick={() => {
                              setTargetAsset(a);
                              setTargetFlag(false);
                              setReason('');
                              setModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-amber-300 border border-[#334155] rounded-lg"
                          >
                            <PowerOff className="w-3.5 h-3.5" />
                            {tr('Quitar líder', 'Remove leader', '取消组长标记')}
                          </button>
                        ) : (
                          <span className="text-[#64748B]">{tr('Solo lectura', 'Read-only', '只读')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : history.length === 0 ? (
        <EmptyState
          title={tr('Sin historial registrado', 'No history recorded', '暂无变更记录')}
          description={tr(
            'Los cambios de condición de líder quedarán auditados aquí.',
            'Changes to leader status will be audited here.',
            '组长/主管标识的变更记录将在此显示。'
          )}
        />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-3 px-4 font-medium">{tr('Fecha', 'Date', '日期')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Acción', 'Action', '操作')}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                  <th className="py-3 px-4 font-medium">{tr('Colaborador', 'Employee', '员工')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Motivo', 'Reason', '原因')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Responsable', 'Responsible', '操作人')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 px-4 text-[#94A3B8] tabular-nums">{formatNicaraguaDateTime(h.timestamp, language)}</td>
                    <td className={`py-2.5 px-4 font-semibold ${h.action === 'ACTIVADO' ? 'text-amber-300' : 'text-[#94A3B8]'}`}>
                      {h.action === 'ACTIVADO' ? tr('ACTIVADO', 'ENABLED', '已启用') : tr('DESACTIVADO', 'DISABLED', '已关闭')}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{h.assetConsecutive}</td>
                    <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{h.assetSerial}</td>
                    <td className="py-2.5 px-4 text-[#F1F5F9]">{h.employeeName}</td>
                    <td className="py-2.5 px-4 text-[#94A3B8]">{h.reason}</td>
                    <td className="py-2.5 px-4 text-[#94A3B8]">{h.actor.fullName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          targetFlag
            ? tr('Activar indicador de Líder', 'Enable Leader indicator', '启用组长/主管标识')
            : tr('Desactivar indicador de Líder', 'Disable Leader indicator', '关闭组长/主管标识')
        }
        maxWidth="md"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg">
              {t.common.cancel}
            </button>
            <button type="button" disabled={submitting} onClick={handleConfirm} className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50">
              {t.common.confirm}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {targetFlag ? (
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                {tr('Equipo asignado *', 'Assigned asset *', '已分配设备 *')}
              </label>
              <select
                value={targetAsset?.id || ''}
                onChange={(e) => setTargetAsset(nonLeaderAssigned.find((x) => x.id === e.target.value) || null)}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              >
                <option value="">{tr('— Seleccione laptop asignada —', '— Select assigned laptop —', '— 请选择已分配笔记本 —')}</option>
                {nonLeaderAssigned.map((a) => (
                  <option key={a.id} value={a.id}>
                    #{a.consecutiveNumber} · {a.serial} · {a.assignedUser?.fullName} ({a.assignedUser?.department})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p className="text-sm text-[#F1F5F9]">
              {tr('Equipo: ', 'Asset: ', '设备：')}
              <strong className="font-mono">#{targetAsset?.consecutiveNumber} ({targetAsset?.serial})</strong> — {targetAsset?.assignedUser?.fullName}
            </p>
          )}
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">
              {tr('Motivo del cambio *', 'Reason for change *', '变更原因 *')}
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={tr(
                'Ej. Promoción a líder de cobranza / cambio de funciones...',
                'e.g. Promotion to collections leader / role change...',
                '例如：晋升为催收组长 / 岗位调整...'
              )}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
