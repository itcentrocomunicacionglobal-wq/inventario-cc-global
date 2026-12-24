import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck, ClipboardPaste, Download, Pause, Play, Plus, ScanLine } from 'lucide-react';
import type { PhysicalCountSession } from '../types/extended';
import {
  createPhysicalCountSession,
  generateAuditFromCountSession,
  listPhysicalCountSessions,
  processBulkScanReadings,
  processScanReading,
  updateCountSessionStatus,
} from '../services/physicalCountService';
import { exportPhysicalCountToExcel } from '../services/excelExportService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

export default function PhysicalCountPage() {
  const { activeAssets } = useInventory();
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const canManage = hasRole(['SUPER_ADMIN', 'IT']);

  const scanRef = useRef<HTMLInputElement | null>(null);
  const [sessions, setSessions] = useState<PhysicalCountSession[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [foundLocation, setFoundLocation] = useState('');
  const [scanObs, setScanObs] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    departmentOrLocation: 'Oficina Principal',
    areaToReview: 'Todas las áreas',
    scopeType: 'TODO' as 'TODO' | 'DEPARTAMENTO' | 'ESTADO' | 'MARCA',
    scopeValue: '',
    observations: '',
  });

  const load = async (selectId?: string) => {
    const list = await listPhysicalCountSessions();
    setSessions(list);
    if (selectId) setActiveId(selectId);
    else if (!activeId && list.length > 0) setActiveId(list[0].id);
  };

  useEffect(() => {
    void load();
  }, []);

  const current = useMemo(
    () => sessions.find((s) => s.id === activeId) || null,
    [sessions, activeId]
  );

  useEffect(() => {
    if (current?.status === 'EN_PROCESO') {
      scanRef.current?.focus();
    }
  }, [current?.id, current?.status]);

  const countMetrics = useMemo(() => {
    if (!current) {
      return { expected: 0, found: 0, pending: 0, extra: 0 };
    }
    const expectedIds = new Set(current.expectedAssets.map((e) => e.assetId));
    const uniqueReadings = current.readings.filter((r) => !r.isDuplicate);
    const foundExpectedIds = new Set(
      uniqueReadings
        .filter((r) => r.matchedAssetId && expectedIds.has(r.matchedAssetId))
        .map((r) => r.matchedAssetId!)
    );
    const extraCount = uniqueReadings.filter(
      (r) => !r.matchedAssetId || !expectedIds.has(r.matchedAssetId)
    ).length;
    const expected = current.expectedAssets.length;
    const found = foundExpectedIds.size;
    return {
      expected,
      found,
      pending: Math.max(0, expected - found),
      extra: extraCount,
    };
  }, [current]);

  const brands = useMemo(
    () => Array.from(new Set(activeAssets.map((a) => a.brand).filter(Boolean))).sort(),
    [activeAssets]
  );
  const departments = useMemo(
    () =>
      Array.from(
        new Set(activeAssets.map((a) => a.assignedUser?.department).filter((x): x is string => Boolean(x)))
      ).sort(),
    [activeAssets]
  );

  const sessionStatusLabel = (st: PhysicalCountSession['status']) => {
    if (st === 'BORRADOR') return tr('BORRADOR', 'DRAFT', '草稿');
    if (st === 'EN_PROCESO') return tr('EN PROCESO', 'IN PROGRESS', '进行中');
    if (st === 'PAUSADA') return tr('PAUSADA', 'PAUSED', '已暂停');
    if (st === 'FINALIZADA') return tr('FINALIZADA', 'FINALIZED', '已完成');
    if (st === 'CANCELADA') return tr('CANCELADA', 'CANCELLED', '已取消');
    return st;
  };

  const scanResultLabel = (res: PhysicalCountSession['readings'][number]['result']) => {
    if (res === 'ENCONTRADO') return tr('ENCONTRADO', 'FOUND', '已找到');
    if (res === 'DUPLICADO') return tr('DUPLICADO', 'DUPLICATE', '重复扫描');
    if (res === 'UBICACION_DIFERENTE') return tr('UBICACIÓN DIFERENTE', 'LOCATION MISMATCH', '位置不符');
    if (res === 'NO_IDENTIFICADO') return tr('NO IDENTIFICADO', 'UNIDENTIFIED', '未识别');
    return tr('AMBIGUO', 'AMBIGUOUS', '存在歧义');
  };

  const handleCreate = async () => {
    setSubmitting(true);
    try {
      const s = await createPhysicalCountSession(form);
      await load(s.id);
      toast.success(
        tr(
          `Sesión ${s.sessionCode} iniciada (${s.expectedAssets.length} equipos esperados).`,
          `Session ${s.sessionCode} started (${s.expectedAssets.length} expected assets).`,
          `已启动盘点会话 ${s.sessionCode}（预计 ${s.expectedAssets.length} 台设备）。`
        )
      );
      setCreateOpen(false);
      setForm({
        name: '',
        departmentOrLocation: 'Oficina Principal',
        areaToReview: 'Todas las áreas',
        scopeType: 'TODO',
        scopeValue: '',
        observations: '',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo crear la sesión.', 'Could not create session.', '无法创建盘点会话。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current || !scanInput.trim()) return;
    try {
      const { session, reading } = await processScanReading({
        sessionId: current.id,
        rawInput: scanInput,
        foundLocation: foundLocation || current.departmentOrLocation,
        observations: scanObs,
      });
      setSessions((prev) => prev.map((s) => (s.id === session.id ? session : s)));
      if (reading.result === 'DUPLICADO') {
        toast.info(tr(`Lectura duplicada: ${reading.serial}`, `Duplicate scan: ${reading.serial}`, `重复扫描：${reading.serial}`));
      } else if (reading.result === 'NO_IDENTIFICADO') {
        toast.error(tr(`No identificado en inventario: ${reading.serial}`, `Not found in inventory: ${reading.serial}`, `库存中未识别：${reading.serial}`));
      } else if (reading.result === 'UBICACION_DIFERENTE') {
        toast.info(tr(`Ubicación diferente: ${reading.serial}`, `Different location: ${reading.serial}`, `位置不符：${reading.serial}`));
      } else {
        toast.success(tr(`Encontrado: #${reading.consecutiveNumber || ''} ${reading.serial}`, `Found: #${reading.consecutiveNumber || ''} ${reading.serial}`, `已找到：#${reading.consecutiveNumber || ''} ${reading.serial}`));
      }
      setScanInput('');
      setScanObs('');
      scanRef.current?.focus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al procesar lectura.', 'Error processing scan.', '处理扫描失败。'));
    }
  };

  const handleStatusChange = async (st: PhysicalCountSession['status']) => {
    if (!current) return;
    try {
      const updated = await updateCountSessionStatus(current.id, st);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      toast.info(
        tr(
          `Sesión ${updated.sessionCode} marcada como ${sessionStatusLabel(st)}.`,
          `Session ${updated.sessionCode} set to ${sessionStatusLabel(st)}.`,
          `会话 ${updated.sessionCode} 已切换为“${sessionStatusLabel(st)}”。`
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo cambiar estado.', 'Could not update status.', '无法更改状态。'));
    }
  };

  const handleGenerateAudit = async () => {
    if (!current) return;
    setSubmitting(true);
    try {
      const audit = await generateAuditFromCountSession(current.id);
      toast.success(
        tr(
          `Auditoría ${audit.auditCode} generada desde el conteo físico.`,
          `Audit ${audit.auditCode} generated from physical count.`,
          `已根据实物盘点生成审计单 ${audit.auditCode}。`
        )
      );
      navigate('/auditoria-fisica');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo generar auditoría.', 'Could not generate audit.', '无法生成审计单。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkSubmit = async () => {
    if (!current || !bulkText.trim()) return;
    setSubmitting(true);
    try {
      const { session, summary } = await processBulkScanReadings({
        sessionId: current.id,
        bulkText,
        foundLocation: foundLocation || current.departmentOrLocation,
        observations: scanObs || tr('Pegado masivo (Excel / Bloc de notas)', 'Bulk paste (Excel / Notepad)', '批量粘贴（Excel / 记事本）'),
      });
      setSessions((prev) => prev.map((s) => (s.id === session.id ? session : s)));
      toast.success(
        tr(
          `Lista procesada: ${summary.found} encontrados, ${summary.outOfScope} fuera de alcance, ${summary.unidentified} no identificados, ${summary.duplicatesSkipped} duplicados omitidos.`,
          `List processed: ${summary.found} found, ${summary.outOfScope} out of scope, ${summary.unidentified} unidentified, ${summary.duplicatesSkipped} duplicates skipped.`,
          `列表已处理：找到 ${summary.found} 台，超出范围 ${summary.outOfScope} 台，未识别 ${summary.unidentified} 台，跳过重复 ${summary.duplicatesSkipped} 条。`
        )
      );
      setBulkText('');
      setBulkOpen(false);
      scanRef.current?.focus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al procesar lista masiva.', 'Error processing bulk list.', '处理批量列表失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!canManage) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">{tr('Conteo Físico', 'Physical Count', '实物盘点')}</h1>
        </div>
        <EmptyState
          title={tr('Acceso restringido', 'Restricted access', '访问受限')}
          description={tr(
            'Solo IT o Super Admin pueden ejecutar sesiones de conteo físico.',
            'Only IT or Super Admin can run physical count sessions.',
            '仅 IT 或超级管理员可执行实物盘点会话。'
          )}
        />
      </div>
    );
  }

  const handleExport = async () => {
    if (!current) return;
    setExporting(true);
    try {
      const name = await exportPhysicalCountToExcel(current, language);
      toast.success(tr(`Excel exportado: ${name}`, `Excel exported: ${name}`, `已导出 Excel：${name}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al exportar Excel.', 'Excel export failed.', '导出 Excel 失败。'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Conteo Físico con Escáner', 'Physical Count with Scanner', '扫码实物盘点')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Lectura rápida compatible con escáner USB, serial, consecutivo, etiqueta combinada (SERIAL CONSECUTIVO) o lista masiva pegada desde Excel.',
              'Fast input compatible with USB scanners, serial, consecutive number, combined label (SERIAL CONSECUTIVE), or bulk list pasted from Excel.',
              '支持 USB 扫码枪、序列号、顺序号、组合标签（序列号 顺序号）或从 Excel 批量粘贴清单。'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {current && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {tr('Exportar Excel', 'Export Excel', '导出 Excel')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
          >
            <Plus className="w-4 h-4" />
            {tr('Nueva sesión de conteo', 'New count session', '新建盘点会话')}
          </button>
        </div>
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          title={tr('Sin sesiones de conteo físico', 'No physical count sessions', '暂无盘点会话')}
          description={tr(
            'Cree una sesión para comenzar a escanear equipos en campo y comparar contra el inventario.',
            'Create a session to start scanning assets on-site and compare against inventory.',
            '请创建一个会话以开始现场扫码并与库存比对。'
          )}
          actionLabel={tr('Crear primera sesión', 'Create first session', '创建首个会话')}
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          {/* Sessions Sidebar */}
          <div className="space-y-2">
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveId(s.id)}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                  s.id === activeId
                    ? 'bg-[#162442] border-[#3B82F6]'
                    : 'bg-[#111C33] border-[#334155] hover:bg-[#162442]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-sky-400">{s.sessionCode}</span>
                  <span className="text-[11px] text-[#94A3B8]">{sessionStatusLabel(s.status)}</span>
                </div>
                <div className="text-sm font-medium text-[#F1F5F9] mt-1 truncate">{s.name}</div>
                <div className="text-[11px] text-[#94A3B8] mt-1 font-mono tabular-nums">
                  {s.readings.filter((r) => !r.isDuplicate && r.matchedAssetId).length} / {s.expectedAssets.length} {tr('encontrados', 'found', '已找到')}
                </div>
              </button>
            ))}
          </div>

          {/* Active Session Workspace */}
          {current && (
            <div className="xl:col-span-3 space-y-5">
              <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-[#F1F5F9]">
                    {current.sessionCode} — {current.name}
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    {current.departmentOrLocation} · {tr('Alcance', 'Scope', '范围')}: {current.scopeType} {current.scopeValue ? `(${current.scopeValue})` : ''} · {tr('Esperados', 'Expected', '预计')}: {current.expectedAssets.length}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {current.status === 'EN_PROCESO' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('PAUSADA')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#162442] text-amber-300 border border-[#334155] rounded-lg"
                    >
                      <Pause className="w-3.5 h-3.5" /> {tr('Pausar', 'Pause', '暂停')}
                    </button>
                  )}
                  {current.status === 'PAUSADA' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('EN_PROCESO')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#162442] text-emerald-400 border border-[#334155] rounded-lg"
                    >
                      <Play className="w-3.5 h-3.5" /> {tr('Reanudar', 'Resume', '继续')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleGenerateAudit}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-[#F1F5F9] rounded-lg"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    {tr('Generar Auditoría Física', 'Generate Physical Audit', '生成实物审计')}
                  </button>
                </div>
              </div>

              {/* Live Summary KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">{tr('Esperados', 'Expected', '预计总数')}</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#F1F5F9] mt-1">
                    {countMetrics.expected}
                  </div>
                </div>
                <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">{tr('Encontrados', 'Found', '已找到')}</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                    {countMetrics.found}
                  </div>
                </div>
                <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">{tr('Pendientes por encontrar', 'Pending to find', '待盘点')}</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-amber-300 mt-1">
                    {countMetrics.pending}
                  </div>
                </div>
                <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">{tr('Extra / Fuera de alcance', 'Extra / Out of scope', '盘盈 / 超出范围')}</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-rose-400 mt-1">
                    {countMetrics.extra}
                  </div>
                </div>
              </div>

              {/* Scanner Input */}
              {current.status === 'EN_PROCESO' && (
                <form
                  onSubmit={handleScanSubmit}
                  className="bg-[#0B1324] border border-[#3B82F6]/50 rounded-xl p-5 grid grid-cols-1 md:grid-cols-4 gap-3"
                >
                  <div className="md:col-span-2">
                    <label className="block text-xs text-sky-300 font-medium mb-1">
                      {tr('Escáner USB / Código de barras / Serial / Consecutivo', 'USB Scanner / Barcode / Serial / Consecutive', 'USB 扫码枪 / 条形码 / 序列号 / 顺序号')}
                    </label>
                    <div className="relative">
                      <ScanLine className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        ref={scanRef}
                        autoFocus
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                        placeholder={tr('Escanee y presione Enter...', 'Scan and press Enter...', '扫码并按回车...')}
                        className="w-full rounded-lg bg-[#111C33] border border-[#334155] pl-9 pr-3 py-2.5 text-sm font-mono text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1">{tr('Ubicación encontrada', 'Found location', '实际位置')}</label>
                    <input
                      value={foundLocation}
                      onChange={(e) => setFoundLocation(e.target.value)}
                      placeholder={current.departmentOrLocation}
                      className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2.5 text-sm text-[#F1F5F9]"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <button
                      type="submit"
                      className="flex-1 px-4 py-2.5 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
                    >
                      {tr('Registrar lectura', 'Log scan', '录入扫描')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkOpen(true)}
                      title={tr('Pegar lista masiva desde Excel o Bloc de notas', 'Paste bulk list from Excel or Notepad', '从 Excel 或记事本批量粘贴')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                    >
                      <ClipboardPaste className="w-4 h-4 text-sky-400" />
                    </button>
                  </div>
                </form>
              )}

              {/* Live Readings Table */}
              <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#334155] text-xs font-semibold text-[#F1F5F9]">
                  {tr(`Lecturas registradas (${current.readings.length})`, `Logged scans (${current.readings.length})`, `已录入记录（${current.readings.length}）`)}
                </div>
                <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                      <tr>
                        <th className="py-2 px-3">#</th>
                        <th className="py-2 px-3">{tr('Serial / Lectura', 'Serial / Scan', '序列号 / 读数')}</th>
                        <th className="py-2 px-3">{t.inventory.cols.consecutive}</th>
                        <th className="py-2 px-3">{tr('Resultado', 'Result', '结果')}</th>
                        <th className="py-2 px-3">{tr('Ubic. encontrada', 'Found location', '实际位置')}</th>
                        <th className="py-2 px-3">{tr('Hora', 'Time', '时间')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#334155]/60">
                      {current.readings.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 px-3 font-mono text-[#94A3B8]">{r.readOrder}</td>
                          <td className="py-2 px-3 font-mono text-[#F1F5F9]">{r.serial}</td>
                          <td className="py-2 px-3 font-mono text-[#94A3B8]">{r.consecutiveNumber ? r.consecutiveNumber : '—'}</td>
                          <td className="py-2 px-3 font-semibold">
                            {r.result === 'ENCONTRADO' && <span className="text-emerald-400">{scanResultLabel(r.result)}</span>}
                            {r.result === 'DUPLICADO' && <span className="text-amber-300">{scanResultLabel(r.result)}</span>}
                            {r.result === 'UBICACION_DIFERENTE' && <span className="text-sky-400">{scanResultLabel(r.result)}</span>}
                            {r.result === 'NO_IDENTIFICADO' && <span className="text-rose-400">{scanResultLabel(r.result)}</span>}
                            {r.result === 'AMBIGUO' && <span className="text-orange-400">{scanResultLabel(r.result)}</span>}
                          </td>
                          <td className="py-2 px-3 text-[#94A3B8]">{r.foundLocation}</td>
                          <td className="py-2 px-3 text-[#94A3B8] tabular-nums">{formatNicaraguaDateTime(r.timestamp, language)}</td>
                        </tr>
                      ))}
                      {current.readings.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#94A3B8]">
                            {tr(
                              'Sin lecturas aún. Enfoque el campo de escáner y comience a leer etiquetas.',
                              'No scans yet. Focus the scanner input and begin reading labels.',
                              '暂无扫码记录，请聚焦扫码输入框开始扫描标签。'
                            )}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tr('Nueva Sesión de Conteo Físico', 'New Physical Count Session', '新建实物盘点会话')}
        maxWidth="lg"
        footer={
          <>
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg">
              {t.common.cancel}
            </button>
            <button type="button" disabled={submitting} onClick={handleCreate} className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg">
              {tr('Iniciar sesión', 'Start session', '启动会话')}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Nombre de la sesión *', 'Session name *', '会话名称 *')}</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={tr('Ej. Conteo Bodega IT Diciembre', 'e.g. IT Warehouse December Count', '例如：12月 IT 仓库盘点')} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Departamento / Ubicación', 'Department / Location', '部门 / 位置')}</label>
            <input value={form.departmentOrLocation} onChange={(e) => setForm({ ...form, departmentOrLocation: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Alcance', 'Scope', '盘点范围')}</label>
            <select value={form.scopeType} onChange={(e) => setForm({ ...form, scopeType: e.target.value as typeof form.scopeType, scopeValue: '' })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]">
              <option value="TODO">{tr('Todo el inventario', 'Entire inventory', '全部库存')}</option>
              <option value="ESTADO">{tr('Por estado principal', 'By primary status', '按主要状态')}</option>
              <option value="DEPARTAMENTO">{tr('Por departamento', 'By department', '按部门')}</option>
              <option value="MARCA">{tr('Por marca', 'By brand', '按品牌')}</option>
            </select>
          </div>
          {form.scopeType === 'ESTADO' && (
            <div className="sm:col-span-2">
              <select value={form.scopeValue} onChange={(e) => setForm({ ...form, scopeValue: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]">
                <option value="">{tr('— Seleccione estado —', '— Select status —', '— 请选择状态 —')}</option>
                <option value="ASIGNADO">{t.status.ASIGNADO}</option>
                <option value="DISPONIBLE">{t.status.DISPONIBLE}</option>
                <option value="MANTENIMIENTO_INTERIOR">{t.status.MANTENIMIENTO_INTERIOR}</option>
              </select>
            </div>
          )}
          {form.scopeType === 'DEPARTAMENTO' && (
            <div className="sm:col-span-2">
              <select value={form.scopeValue} onChange={(e) => setForm({ ...form, scopeValue: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]">
                <option value="">{tr('— Seleccione departamento —', '— Select department —', '— 请选择部门 —')}</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          )}
          {form.scopeType === 'MARCA' && (
            <div className="sm:col-span-2">
              <select value={form.scopeValue} onChange={(e) => setForm({ ...form, scopeValue: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]">
                <option value="">{tr('— Seleccione marca —', '— Select brand —', '— 请选择品牌 —')}</option>
                {brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Observaciones', 'Observations', '备注')}</label>
            <textarea rows={2} value={form.observations} onChange={(e) => setForm({ ...form, observations: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
          </div>
        </div>
      </Modal>

      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title={tr('Pegar lista masiva (Excel / Bloc de notas)', 'Paste bulk list (Excel / Notepad)', '批量粘贴清单（Excel / 记事本）')}
        subtitle={tr(
          'Una lectura por línea: serial, consecutivo o etiqueta combinada (ej. HK4D3R1 160). Los duplicados ya leídos se omiten automáticamente.',
          'One reading per line: serial, consecutive, or combined label (e.g. HK4D3R1 160). Already scanned duplicates are skipped automatically.',
          '每行一条记录：序列号、顺序号或组合标签（如 HK4D3R1 160）。已扫描的重复项将自动跳过。'
        )}
        maxWidth="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting || !bulkText.trim()}
              onClick={handleBulkSubmit}
              className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting ? tr('Procesando...', 'Processing...', '处理中...') : tr('Procesar lista', 'Process list', '处理列表')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <textarea
            rows={10}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={'HK4D3R1 160\nPF4E2P1G\n209'}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] p-3 text-xs font-mono text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
          />
          <p className="text-[11px] text-[#94A3B8]">
            {tr('Líneas detectadas:', 'Detected lines:', '已检测行数：')}{' '}
            <span className="font-mono text-[#F1F5F9]">
              {bulkText.split(/\r?\n/).filter((l) => l.trim().length > 0).length}
            </span>
          </p>
        </div>
      </Modal>
    </div>
  );
}
