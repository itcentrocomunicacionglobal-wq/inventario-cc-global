import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { CheckCircle2, FileSpreadsheet, Printer } from 'lucide-react';
import type { AuditDiscrepancyItem, PhysicalAuditRecord } from '../types/extended';
import {
  closePhysicalAudit,
  listPhysicalAudits,
  resolveAuditDiscrepancy,
} from '../services/physicalCountService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { exportPhysicalAuditToExcel } from '../services/excelExportService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

export default function PhysicalAuditPage() {
  const { refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const canManage = hasRole(['SUPER_ADMIN', 'IT']);

  const [audits, setAudits] = useState<PhysicalAuditRecord[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [classFilter, setClassFilter] = useState<'TODAS' | AuditDiscrepancyItem['classification']>('TODAS');
  const [resolveTarget, setResolveTarget] = useState<AuditDiscrepancyItem | null>(null);
  const [resolveAction, setResolveAction] = useState<NonNullable<AuditDiscrepancyItem['resolutionAction']>>('CONFIRMAR_COINCIDENCIA');
  const [resolveNotes, setResolveNotes] = useState('');
  const [closeObs, setCloseObs] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const list = await listPhysicalAudits();
    setAudits(list);
    if (!selectedId && list.length > 0) setSelectedId(list[0].id);
  };

  useEffect(() => {
    void load();
  }, []);

  const current = useMemo(
    () => audits.find((a) => a.id === selectedId) || null,
    [audits, selectedId]
  );

  const kpis = useMemo(() => {
    if (!current) return null;
    return {
      match: current.items.filter((i) => i.classification === 'COINCIDENCIA').length,
      missing: current.items.filter((i) => i.classification === 'NO_ENCONTRADO').length,
      unregistered: current.items.filter((i) => i.classification === 'NO_REGISTRADO').length,
      diffLoc: current.items.filter((i) => i.classification === 'UBICACION_DIFERENTE').length,
    };
  }, [current]);

  const filteredItems = useMemo(() => {
    if (!current) return [];
    if (classFilter === 'TODAS') return current.items;
    return current.items.filter((i) => i.classification === classFilter);
  }, [current, classFilter]);

  const classLabel = (c: 'TODAS' | AuditDiscrepancyItem['classification']) => {
    switch (c) {
      case 'TODAS':
        return tr('TODAS', 'ALL', '全部');
      case 'COINCIDENCIA':
        return tr('COINCIDENCIA', 'MATCH', '一致');
      case 'NO_ENCONTRADO':
        return tr('NO ENCONTRADO', 'NOT FOUND', '未找到');
      case 'NO_REGISTRADO':
        return tr('NO REGISTRADO', 'UNREGISTERED', '未登记');
      case 'UBICACION_DIFERENTE':
        return tr('UBICACIÓN DIFERENTE', 'LOCATION MISMATCH', '位置不符');
    }
  };

  const resolutionLabel = (a?: AuditDiscrepancyItem['resolutionAction']) => {
    switch (a) {
      case 'CONFIRMAR_COINCIDENCIA':
        return tr('Confirmada coincidencia', 'Match confirmed', '已确认一致');
      case 'CORREGIR_UBICACION':
        return tr('Ubicación actualizada', 'Location updated', '已更新位置');
      case 'MANTENER_PENDIENTE':
        return tr('Pendiente de revisión', 'Pending review', '待复核');
      case 'REVISION_ALTA':
        return tr('En revisión de alta', 'Pending creation review', '待新增审核');
      case 'REPORTAR_PERDIDA':
        return tr('Requiere reporte de pérdida', 'Loss report required', '需手动报失');
      default:
        return a || 'OK';
    }
  };

  const handleResolve = async () => {
    if (!current || !resolveTarget) return;
    setSubmitting(true);
    try {
      const updated = await resolveAuditDiscrepancy({
        auditId: current.id,
        itemId: resolveTarget.id,
        action: resolveAction,
        notes: resolveNotes,
      });
      setAudits((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      await refreshAll();
      toast.success(tr('Diferencia resuelta y auditada.', 'Discrepancy resolved and audited.', '差异已处理并记录审计。'));
      setResolveTarget(null);
      setResolveNotes('');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al resolver diferencia.', 'Error resolving discrepancy.', '处理差异失败。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseAudit = async () => {
    if (!current) return;
    setSubmitting(true);
    try {
      const updated = await closePhysicalAudit(current.id, closeObs);
      setAudits((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      toast.success(
        tr(
          `Auditoría ${updated.auditCode} cerrada.`,
          `Audit ${updated.auditCode} closed.`,
          `审计单 ${updated.auditCode} 已关闭。`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al cerrar auditoría.', 'Error closing audit.', '关闭审计失败。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async () => {
    if (!current) return;
    await exportPhysicalAuditToExcel(current, language);
    toast.success(
      tr(
        `Reporte Excel de ${current.auditCode} descargado.`,
        `Excel report for ${current.auditCode} downloaded.`,
        `已下载 ${current.auditCode} 的 Excel 报表。`
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Auditoría Física y Conciliación', 'Physical Audit and Reconciliation', '实物审计与对账')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Comparación del conteo físico contra el inventario teórico. Los faltantes nunca se marcan automáticamente como perdidos.',
              'Comparison of physical count against book inventory. Missing items are never automatically marked as lost.',
              '将实物盘点结果与账面库存比对。未盘点到的设备绝不会自动标记为遗失。'
            )}
          </p>
        </div>
        {current && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
            >
              <FileSpreadsheet className="w-4 h-4" /> {tr('Exportar Excel', 'Export Excel', '导出 Excel')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
            >
              <Printer className="w-4 h-4" /> {tr('Imprimir Acta', 'Print Report', '打印单据')}
            </button>
          </div>
        )}
      </div>

      {audits.length === 0 ? (
        <EmptyState
          title={tr('Sin auditorías físicas generadas', 'No physical audits generated', '暂无实物审计单')}
          description={tr(
            "Finalice una sesión en Conteo Físico y presione 'Generar Auditoría Física' para analizar diferencias.",
            "Finish a Physical Count session and click 'Generate Physical Audit' to analyze discrepancies.",
            '请在“实物盘点”中完成会话后点击“生成实物审计”以分析差异。'
          )}
        />
      ) : (
        <div className="space-y-5">
          <div className="no-print flex flex-wrap items-center gap-3">
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              {audits.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.auditCode} — {a.sessionName} ({a.status === 'ABIERTA' ? tr('ABIERTA', 'OPEN', '进行中') : tr('CERRADA', 'CLOSED', '已关闭')})
                </option>
              ))}
            </select>
          </div>

          {current && kpis && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4">
                  <div className="text-xs text-[#94A3B8]">{tr('Coincidencias', 'Matches', '一致')}</div>
                  <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">{kpis.match}</div>
                </div>
                <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4">
                  <div className="text-xs text-[#94A3B8]">{tr('No encontrados', 'Not found', '未找到')}</div>
                  <div className="text-2xl font-bold font-mono text-rose-400 mt-1">{kpis.missing}</div>
                </div>
                <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4">
                  <div className="text-xs text-[#94A3B8]">{tr('No registrados / fuera alcance', 'Unregistered / out of scope', '未登记 / 超出范围')}</div>
                  <div className="text-2xl font-bold font-mono text-amber-400 mt-1">{kpis.unregistered}</div>
                </div>
                <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4">
                  <div className="text-xs text-[#94A3B8]">{tr('Ubicación diferente', 'Different location', '位置不符')}</div>
                  <div className="text-2xl font-bold font-mono text-sky-400 mt-1">{kpis.diffLoc}</div>
                </div>
              </div>

              <div className="no-print flex flex-wrap gap-2">
                {(['TODAS', 'NO_ENCONTRADO', 'NO_REGISTRADO', 'UBICACION_DIFERENTE', 'COINCIDENCIA'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setClassFilter(k)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                      classFilter === k ? 'bg-[#2563EB] text-[#F1F5F9]' : 'bg-[#111C33] text-[#94A3B8] border border-[#334155]'
                    }`}
                  >
                    {classLabel(k)}
                  </button>
                ))}
              </div>

              <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden print:bg-white print:text-black print:border-black">
                <div className="hidden print:block p-4 border-b border-black">
                  <h2 className="text-lg font-bold">
                    {tr('ACTA DE AUDITORÍA FÍSICA', 'PHYSICAL AUDIT REPORT', '实物审计报告')} — {current.auditCode}
                  </h2>
                  <p className="text-xs">{current.sessionName} · {current.departmentOrLocation} · {formatNicaraguaDateTime(current.createdAt, language)}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left print:bg-neutral-100 print:text-black">
                      <tr>
                        <th className="py-2.5 px-3">{t.inventory.cols.consecutive}</th>
                        <th className="py-2.5 px-3">{t.inventory.cols.serial}</th>
                        <th className="py-2.5 px-3">{tr('Ubic. esperada', 'Expected location', '预期位置')}</th>
                        <th className="py-2.5 px-3">{tr('Ubic. encontrada', 'Found location', '实际位置')}</th>
                        <th className="py-2.5 px-3">{tr('Clasificación', 'Classification', '分类')}</th>
                        <th className="py-2.5 px-3">{tr('Resolución', 'Resolution', '处理结果')}</th>
                        <th className="no-print py-2.5 px-3 text-right">{tr('Acción', 'Action', '操作')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#334155]/60 print:divide-neutral-300">
                      {filteredItems.slice(0, 200).map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 px-3 font-mono">{item.consecutiveNumber ? item.consecutiveNumber : '—'}</td>
                          <td className="py-2 px-3 font-mono">{item.serial}</td>
                          <td className="py-2 px-3">{item.expectedLocation}</td>
                          <td className="py-2 px-3">{item.foundLocation}</td>
                          <td className="py-2 px-3 font-semibold">{classLabel(item.classification)}</td>
                          <td className="py-2 px-3">
                            {item.resolved ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400 print:text-black">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {resolutionLabel(item.resolutionAction)}
                              </span>
                            ) : (
                              <span className="text-amber-300 print:text-black">{tr('Pendiente', 'Pending', '待处理')}</span>
                            )}
                          </td>
                          <td className="no-print py-2 px-3 text-right">
                            {canManage && current.status === 'ABIERTA' && item.classification !== 'COINCIDENCIA' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setResolveTarget(item);
                                  setResolveAction(
                                    item.classification === 'UBICACION_DIFERENTE'
                                      ? 'CORREGIR_UBICACION'
                                      : 'MANTENER_PENDIENTE'
                                  );
                                }}
                                className="px-2.5 py-1 bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                              >
                                {tr('Resolver', 'Resolve', '处理')}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {canManage && current.status === 'ABIERTA' && (
                <div className="no-print bg-[#111C33] border border-[#334155] rounded-xl p-4 flex flex-wrap items-center gap-3">
                  <input
                    value={closeObs}
                    onChange={(e) => setCloseObs(e.target.value)}
                    placeholder={tr(
                      'Observaciones finales de cierre de auditoría...',
                      'Final observations for closing this audit...',
                      '审计结案最终备注...'
                    )}
                    className="flex-1 min-w-[240px] rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
                  />
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleCloseAudit}
                    className="px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-[#F1F5F9] rounded-lg"
                  >
                    {tr('Cerrar auditoría', 'Close audit', '关闭审计')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <Modal
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title={tr(
          `Resolver diferencia — ${resolveTarget?.serial || ''}`,
          `Resolve discrepancy — ${resolveTarget?.serial || ''}`,
          `处理差异 — ${resolveTarget?.serial || ''}`
        )}
        maxWidth="md"
        footer={
          <>
            <button type="button" onClick={() => setResolveTarget(null)} className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg">
              {t.common.cancel}
            </button>
            <button type="button" disabled={submitting} onClick={handleResolve} className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg">
              {tr('Guardar resolución', 'Save resolution', '保存处理结果')}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Acción', 'Action', '处理方式')}</label>
            <select value={resolveAction} onChange={(e) => setResolveAction(e.target.value as typeof resolveAction)} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]">
              <option value="CONFIRMAR_COINCIDENCIA">{tr('Confirmar coincidencia', 'Confirm match', '确认一致')}</option>
              <option value="CORREGIR_UBICACION">{tr('Actualizar ubicación al lugar encontrado', 'Update location to found place', '更新为实际发现位置')}</option>
              <option value="MANTENER_PENDIENTE">{tr('Mantener pendiente de revisión', 'Keep pending review', '保持待复核')}</option>
              <option value="REVISION_ALTA">{tr('Enviar a revisión de alta', 'Send to registration review', '转入新增登记复核')}</option>
              <option value="REPORTAR_PERDIDA">{tr('Requiere reporte manual de pérdida', 'Requires manual loss report', '需手动提交报失')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Notas de resolución', 'Resolution notes', '处理说明')}</label>
            <textarea rows={3} value={resolveNotes} onChange={(e) => setResolveNotes(e.target.value)} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
