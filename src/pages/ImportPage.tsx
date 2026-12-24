import React, { useMemo, useRef, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { ColumnMapping, EquivalenceRule, PrimaryStatus } from '../types';
import {
  autoDetectColumnMapping,
  buildDefaultEquivalenceRules,
  buildImportPreview,
  commitImport,
  downloadImportErrorsCsv,
  loadAttachedRoujiCsv,
  parseSpreadsheetFile,
  type ImportPreviewRow,
  type ParsedSpreadsheet,
} from '../services/importService';
import { useInventory } from '../contexts/InventoryContext';
import { useToast } from '../contexts/ToastContext';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { PrimaryStatusLabel } from '../components/ui/StatusText';
import { EmptyState } from '../components/ui/EmptyState';

export default function ImportPage() {
  const { hasRole } = useAuth();
  const { refreshAll } = useInventory();
  const { t, tr } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canImport = hasRole(['SUPER_ADMIN', 'IT']);

  const mappingLabels: { key: keyof ColumnMapping; label: string; required?: boolean }[] = [
    { key: 'serial', label: tr('Serial / Número de serie', 'Serial / Serial number', '序列号'), required: true },
    { key: 'consecutive', label: tr('Consecutivo (opcional)', 'Consecutive (optional)', '资产编号（可选）') },
    { key: 'brandModel', label: tr('Marca y modelo combinado', 'Combined brand and model', '品牌与型号合并列') },
    { key: 'brand', label: tr('Marca (si viene separada)', 'Brand (if separate)', '品牌（如分开）') },
    { key: 'model', label: tr('Modelo (si viene separado)', 'Model (if separate)', '型号（如分开）') },
    { key: 'status', label: tr('Estado / Condición', 'Status / Condition', '状态 / 状况') },
    { key: 'assignedName', label: tr('Nombre del colaborador', 'Employee name', '员工姓名') },
    { key: 'cedula', label: tr('Cédula', 'ID number', '证件号') },
    { key: 'department', label: tr('Departamento', 'Department', '部门') },
    { key: 'comment', label: tr('Comentario / Notas', 'Comment / Notes', '备注 / 说明') },
    { key: 'purchaseDate', label: tr('Fecha de compra', 'Purchase date', '购买日期') },
    { key: 'price', label: tr('Precio', 'Price', '价格') },
    { key: 'ipAddress', label: tr('Dirección IP', 'IP Address', 'IP 地址') },
  ];

  const [sheet, setSheet] = useState<ParsedSpreadsheet | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [rules, setRules] = useState<EquivalenceRule[]>([]);
  const [detectWarranty, setDetectWarranty] = useState(true);
  const [preview, setPreview] = useState<ImportPreviewRow[] | null>(null);
  const [previewFilter, setPreviewFilter] = useState<'TODOS' | 'VALIDO' | 'CONFLICTO_EXISTENTE' | 'ERROR'>('TODOS');
  const [busy, setBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lastSummary, setLastSummary] = useState<{
    created: number;
    updated: number;
    skipped: number;
    errors: number;
    fileName: string;
  } | null>(null);

  const setupSheet = (parsed: ParsedSpreadsheet) => {
    const autoMap = autoDetectColumnMapping(parsed.headers);
    const uniqueStatuses = autoMap.status
      ? Array.from(
          new Set(
            parsed.rows
              .map((r) => (r[autoMap.status] || '').trim())
              .filter(Boolean)
          )
        )
      : [];
    const defaultRules = buildDefaultEquivalenceRules(uniqueStatuses);
    setSheet(parsed);
    setMapping(autoMap);
    setRules(defaultRules);
    setPreview(null);
    setLastSummary(null);
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setupSheet(parsed);
      toast.success(
        tr(
          `Archivo "${parsed.fileName}" cargado (${parsed.rows.length} filas).`,
          `File "${parsed.fileName}" loaded (${parsed.rows.length} rows).`,
          `文件“${parsed.fileName}”已加载（${parsed.rows.length} 行）。`
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo leer el archivo.', 'Could not read the file.', '无法读取文件。'));
    } finally {
      setBusy(false);
    }
  };

  const handleLoadAttachedRouji = async () => {
    setBusy(true);
    try {
      const parsed = await loadAttachedRoujiCsv();
      setupSheet(parsed);
      toast.success(
        tr(
          `Base Rouji cargada (${parsed.rows.length} filas). Revise el mapeo y genere la vista previa.`,
          `Rouji base loaded (${parsed.rows.length} rows). Review mapping and generate preview.`,
          `已加载 Rouji 基础数据（${parsed.rows.length} 行）。请核对列映射并生成预览。`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('No se pudo cargar roujie_bd8c318a.csv.', 'Could not load roujie_bd8c318a.csv.', '无法加载 roujie_bd8c318a.csv。')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStatusColumnChange = (colName: string) => {
    if (!mapping || !sheet) return;
    const nextMap = { ...mapping, status: colName };
    setMapping(nextMap);
    const uniqueStatuses = colName
      ? Array.from(
          new Set(sheet.rows.map((r) => (r[colName] || '').trim()).filter(Boolean))
        )
      : [];
    setRules(buildDefaultEquivalenceRules(uniqueStatuses));
    setPreview(null);
  };

  const handleGeneratePreview = async () => {
    if (!sheet || !mapping) return;
    if (!mapping.serial) {
      toast.error(
        tr(
          'Debe asignar la columna correspondiente al Número de serie.',
          'Please map the Serial Number column.',
          '必须指定序列号对应的列。'
        )
      );
      return;
    }
    setBusy(true);
    try {
      const rows = await buildImportPreview(sheet, mapping, rules, detectWarranty);
      setPreview(rows);
      setPreviewFilter('TODOS');
      toast.info(
        tr(
          `Vista previa generada: ${rows.length} filas analizadas.`,
          `Preview generated: ${rows.length} rows analyzed.`,
          `预览已生成：已分析 ${rows.length} 行。`
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al generar vista previa.', 'Error generating preview.', '生成预览失败。'));
    } finally {
      setBusy(false);
    }
  };

  const updateRowAction = (rowIndex: number, action: ImportPreviewRow['action']) => {
    setPreview((prev) =>
      prev ? prev.map((r) => (r.rowIndex === rowIndex ? { ...r, action } : r)) : null
    );
  };

  const setAllConflictsAction = (action: 'ACTUALIZAR' | 'OMITIR') => {
    setPreview((prev) =>
      prev
        ? prev.map((r) =>
            r.validationState === 'CONFLICTO_EXISTENTE' ? { ...r, action } : r
          )
        : null
    );
  };

  const handleCommit = async () => {
    if (!preview || !sheet) return;
    setBusy(true);
    try {
      const summary = await commitImport(preview, sheet.fileName);
      await refreshAll();
      setLastSummary({ ...summary, fileName: sheet.fileName });
      toast.success(
        tr(
          `Importación finalizada: ${summary.created} nuevos, ${summary.updated} actualizados, ${summary.skipped} omitidos.`,
          `Import finished: ${summary.created} created, ${summary.updated} updated, ${summary.skipped} skipped.`,
          `导入完成：新增 ${summary.created}，更新 ${summary.updated}，跳过 ${summary.skipped}。`
        )
      );
      setPreview(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al confirmar importación.', 'Error confirming import.', '确认导入失败。'));
    } finally {
      setBusy(false);
    }
  };

  const stats = useMemo(() => {
    if (!preview) return null;
    return {
      total: preview.length,
      valid: preview.filter((r) => r.validationState === 'VALIDO').length,
      conflicts: preview.filter((r) => r.validationState === 'CONFLICTO_EXISTENTE').length,
      duplicates: preview.filter((r) => r.validationState === 'DUPLICADO_ARCHIVO').length,
      errors: preview.filter((r) => r.validationState === 'ERROR').length,
      toCreate: preview.filter((r) => r.validationState === 'VALIDO' && r.action === 'IMPORTAR').length,
      toUpdate: preview.filter((r) => r.validationState === 'CONFLICTO_EXISTENTE' && r.action === 'ACTUALIZAR').length,
      toSkip: preview.filter((r) => r.action === 'OMITIR').length,
      leadersDetected: preview.filter((r) => r.isLeader && r.validationState === 'VALIDO').length,
      lostDetected: preview.filter((r) => r.isLost && r.validationState === 'VALIDO').length,
      warrantyHints: preview.filter((r) => r.isWarranty && r.validationState === 'VALIDO').length,
    };
  }, [preview]);

  const filteredPreview = useMemo(() => {
    if (!preview) return [];
    if (previewFilter === 'TODOS') return preview;
    if (previewFilter === 'ERROR') {
      return preview.filter(
        (r) => r.validationState === 'ERROR' || r.validationState === 'DUPLICADO_ARCHIVO'
      );
    }
    return preview.filter((r) => r.validationState === previewFilter);
  }, [preview, previewFilter]);

  if (!canImport) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">
            {tr('Importación Rouji (CSV / Excel)', 'Rouji Import (CSV / Excel)', 'Rouji 导入（CSV / Excel）')}
          </h1>
        </div>
        <EmptyState
          title={tr('Acceso restringido', 'Restricted access', '访问受限')}
          description={tr(
            'Solo usuarios con rol IT o Super Admin pueden importar archivos masivos al inventario.',
            'Only IT or Super Admin users can import bulk files into the inventory.',
            '仅 IT 或超级管理员角色可以批量导入库存文件。'
          )}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Importación Rouji (CSV / Excel)', 'Rouji Import (CSV / Excel)', 'Rouji 导入（CSV / Excel）')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Carga masiva con mapeo de columnas, equivalencias de estado, detección de duplicados y confirmación explícita.',
              'Bulk import with column mapping, status equivalences, duplicate detection, and explicit confirmation.',
              '支持列映射、状态规则映射、重复检测与手动确认的批量导入。'
            )}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            {tr(
              'Punto de extensión preparado para la futura integración inteligente con Rouji en Visual Studio Code; actualmente opera mediante importación manual validada sin sincronización automática simulada.',
              'Extension point ready for future Rouji backend integration in Visual Studio Code; currently operates via validated manual import with no simulated sync.',
              '已预留用于后续在 Visual Studio Code 接入 Rouji 智能助手的扩展接口；当前采用手动校验导入，无模拟自动同步。'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLoadAttachedRouji}
          disabled={busy}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg transition-colors disabled:opacity-50"
        >
          <FileSpreadsheet className="w-4 h-4" />
          {tr(
            'Cargar roujie_bd8c318a.csv adjunto (657 registros)',
            'Load attached roujie_bd8c318a.csv (657 rows)',
            '加载随附的 roujie_bd8c318a.csv（657 条）'
          )}
        </button>
      </div>

      {lastSummary && (
        <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-[#F1F5F9]">
                {tr('Importación confirmada', 'Import confirmed', '导入已确认')} — {lastSummary.fileName}
              </h2>
              <p className="text-xs text-[#94A3B8] mt-1 font-mono tabular-nums">
                {tr('Nuevos', 'New', '新增')}: {lastSummary.created} · {tr('Actualizados', 'Updated', '更新')}: {lastSummary.updated} · {tr('Omitidos', 'Skipped', '跳过')}: {lastSummary.skipped} · {tr('Errores', 'Errors', '错误')}: {lastSummary.errors}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/inventario')}
            className="px-4 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
          >
            {tr('Ir al Inventario General', 'Go to General Inventory', '前往总库存')}
          </button>
        </div>
      )}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void handleFile(file);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
          isDragging
            ? 'border-[#3B82F6] bg-[#162442]/60'
            : 'border-[#334155] bg-[#0B1324] hover:border-[#3B82F6]/70'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
        />
        <Upload className="w-8 h-8 text-[#3B82F6] mx-auto mb-3" />
        <p className="text-sm font-medium text-[#F1F5F9]">
          {sheet
            ? tr(
                `Archivo cargado: ${sheet.fileName} (${sheet.rows.length} filas, ${sheet.headers.length} columnas)`,
                `Loaded file: ${sheet.fileName} (${sheet.rows.length} rows, ${sheet.headers.length} columns)`,
                `已加载文件：${sheet.fileName}（${sheet.rows.length} 行，${sheet.headers.length} 列）`
              )
            : tr(
                'Arrastre aquí un archivo .csv o .xlsx, o haga clic para seleccionar',
                'Drag a .csv or .xlsx file here, or click to select',
                '将 .csv 或 .xlsx 文件拖到此处，或点击选择文件'
              )}
        </p>
        <p className="text-xs text-[#94A3B8] mt-1">
          {tr(
            'No se modifica el inventario hasta que usted confirme la importación en el paso final.',
            'Inventory is not modified until you confirm the import in the final step.',
            '在最后一步确认导入前，不会修改现有库存数据。'
          )}
        </p>
      </div>

      {/* Column Mapping + Equivalence Rules */}
      {sheet && mapping && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">{tr('1. Mapeo de columnas', '1. Column mapping', '1. 列映射')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {mappingLabels.map(({ key, label, required }) => (
                <div key={key}>
                  <label className="block text-xs text-[#94A3B8] mb-1">
                    {label} {required && <span className="text-rose-400">*</span>}
                  </label>
                  <select
                    value={mapping[key]}
                    onChange={(e) => {
                      if (key === 'status') {
                        handleStatusColumnChange(e.target.value);
                      } else {
                        setMapping({ ...mapping, [key]: e.target.value });
                        setPreview(null);
                      }
                    }}
                    className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
                  >
                    <option value="">{tr('— No mapear —', '— Do not map —', '— 不映射 —')}</option>
                    {sheet.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-[#94A3B8] pt-2 cursor-pointer">
              <input
                type="checkbox"
                checked={detectWarranty}
                onChange={(e) => {
                  setDetectWarranty(e.target.checked);
                  setPreview(null);
                }}
                className="rounded border-[#334155] bg-[#0B1324] accent-[#2563EB]"
              />
              {tr(
                'Detectar indicador Garantía cuando el comentario mencione "garantía" o "GlobalPro"',
                'Detect Warranty indicator when comments mention "garantía" or "GlobalPro"',
                '当备注包含“garantía”或“GlobalPro”时自动标记保修状态'
              )}
            </label>
          </div>

          <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              {tr('2. Equivalencias de estado', '2. Status equivalences', '2. 状态映射规则')} ({rules.length})
            </h2>
            {rules.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                {tr(
                  'Seleccione la columna de Estado / Condición para configurar reglas de conversión.',
                  'Select the Status / Condition column to configure conversion rules.',
                  '请先选择状态/状况列以配置转换规则。'
                )}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#334155] text-[#94A3B8] text-left">
                      <th className="py-2 pr-2 font-medium">{tr('Valor en archivo', 'File value', '文件原值')}</th>
                      <th className="py-2 px-2 font-medium">{tr('Estado principal', 'Primary status', '主状态')}</th>
                      <th className="py-2 px-2 font-medium text-center">{tr('Perdida', 'Lost', '遗失')}</th>
                      <th className="py-2 px-2 font-medium text-center">{tr('Garantía', 'Warranty', '保修')}</th>
                      <th className="py-2 pl-2 font-medium">{tr('Nota', 'Note', '备注')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#334155]/60">
                    {rules.map((r, idx) => (
                      <tr key={r.sourceValue}>
                        <td className="py-2 pr-2 text-[#F1F5F9] font-medium max-w-[160px] truncate" title={r.sourceValue}>
                          {r.sourceValue}
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={r.targetStatus}
                            onChange={(e) => {
                              const next = [...rules];
                              next[idx] = { ...r, targetStatus: e.target.value as PrimaryStatus };
                              setRules(next);
                              setPreview(null);
                            }}
                            className="rounded bg-[#0B1324] border border-[#334155] px-2 py-1 text-xs text-[#F1F5F9]"
                          >
                            <option value="ASIGNADO">{t.status.ASIGNADO}</option>
                            <option value="DISPONIBLE">{t.status.DISPONIBLE}</option>
                            <option value="MANTENIMIENTO_INTERIOR">{t.status.MANTENIMIENTO_INTERIOR}</option>
                          </select>
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={r.setLost}
                            onChange={(e) => {
                              const next = [...rules];
                              next[idx] = { ...r, setLost: e.target.checked };
                              setRules(next);
                              setPreview(null);
                            }}
                            className="accent-rose-500"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={r.setWarranty}
                            onChange={(e) => {
                              const next = [...rules];
                              next[idx] = { ...r, setWarranty: e.target.checked };
                              setRules(next);
                              setPreview(null);
                            }}
                            className="accent-indigo-500"
                          />
                        </td>
                        <td className="py-2 pl-2">
                          <input
                            type="text"
                            value={r.noteSuffix}
                            onChange={(e) => {
                              const next = [...rules];
                              next[idx] = { ...r, noteSuffix: e.target.value };
                              setRules(next);
                              setPreview(null);
                            }}
                            placeholder={tr('Opcional', 'Optional', '可选')}
                            className="w-28 rounded bg-[#0B1324] border border-[#334155] px-2 py-1 text-xs text-[#F1F5F9]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleGeneratePreview}
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                {tr('Generar vista previa', 'Generate preview', '生成预览')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Table & Confirm */}
      {preview && stats && (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#F1F5F9]">
                {tr('3. Vista previa antes de confirmar', '3. Preview before confirming', '3. 确认前预览')}
              </h2>
              <p className="text-xs text-[#94A3B8] mt-1 font-mono tabular-nums">
                {tr('Total', 'Total', '总计')}: {stats.total} · {tr('Válidos', 'Valid', '有效')}: {stats.valid} · {tr('Conflictos existentes', 'Existing conflicts', '冲突记录')}: {stats.conflicts} · {tr('Errores/Duplicados', 'Errors/Duplicates', '错误/重复')}: {stats.errors + stats.duplicates}
              </p>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                {tr('Detecciones automáticas en filas válidas —', 'Auto-detections in valid rows —', '有效行自动识别 —')} {tr('Líderes', 'Leaders', '主管')}: {stats.leadersDetected} · {tr('Perdida', 'Lost', '遗失')}: {stats.lostDetected} · {tr('Garantía (nota)', 'Warranty (note)', '保修（备注）')}: {stats.warrantyHints}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stats.errors + stats.duplicates > 0 && (
                <button
                  type="button"
                  onClick={() => downloadImportErrorsCsv(preview)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  {tr('Descargar errores (.csv)', 'Download errors (.csv)', '下载错误记录 (.csv)')}
                </button>
              )}
              {stats.conflicts > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setAllConflictsAction('ACTUALIZAR')}
                    className="px-3 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-amber-300 border border-[#334155] rounded-lg"
                  >
                    {tr('Actualizar conflictos', 'Update conflicts', '更新所有冲突')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllConflictsAction('OMITIR')}
                    className="px-3 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#94A3B8] border border-[#334155] rounded-lg"
                  >
                    {tr('Omitir conflictos', 'Skip conflicts', '跳过所有冲突')}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleCommit}
                disabled={busy || (stats.toCreate === 0 && stats.toUpdate === 0)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-[#F1F5F9] rounded-lg transition-colors disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {tr('Confirmar importación', 'Confirm import', '确认导入')} ({stats.toCreate + stats.toUpdate})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-[#334155] pb-3">
            {(
              [
                ['TODOS', `${tr('Todos', 'All', '全部')} (${stats.total})`],
                ['VALIDO', `${tr('Nuevos válidos', 'Valid new', '有效新增')} (${stats.valid})`],
                ['CONFLICTO_EXISTENTE', `${tr('Conflictos', 'Conflicts', '冲突')} (${stats.conflicts})`],
                ['ERROR', `${tr('Errores y duplicados', 'Errors & duplicates', '错误与重复')} (${stats.errors + stats.duplicates})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreviewFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  previewFilter === key
                    ? 'bg-[#2563EB] text-[#F1F5F9]'
                    : 'bg-[#0B1324] text-[#94A3B8] hover:text-[#F1F5F9] border border-[#334155]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto max-h-[460px] overflow-y-auto border border-[#334155] rounded-lg">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-2.5 px-3 font-medium">{tr('Fila', 'Row', '行号')}</th>
                  <th className="py-2.5 px-3 font-medium">{t.inventory.cols.serial}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Marca / Modelo', 'Brand / Model', '品牌 / 型号')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Estado mapeado', 'Mapped status', '映射状态')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Colaborador / Depto', 'Employee / Dept', '员工 / 部门')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Indicadores', 'Indicators', '附加标记')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Validación', 'Validation', '校验结果')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Acción', 'Action', '操作')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {filteredPreview.slice(0, 200).map((row) => (
                  <tr key={row.rowIndex} className="hover:bg-[#162442]/50">
                    <td className="py-2 px-3 font-mono text-[#94A3B8]">{row.rowIndex}</td>
                    <td className="py-2 px-3 font-mono text-[#F1F5F9]">
                      {row.serial || <span className="text-rose-400">{tr('VACÍO', 'EMPTY', '空')}</span>}
                    </td>
                    <td className="py-2 px-3 text-[#F1F5F9] max-w-[200px] truncate" title={`${row.brand} ${row.exactModel}`}>
                      <span className="font-medium">{row.brand}</span>{' '}
                      <span className="text-[#94A3B8]">{row.exactModel}</span>
                    </td>
                    <td className="py-2 px-3">
                      <PrimaryStatusLabel status={row.mappedStatus} />
                    </td>
                    <td className="py-2 px-3 max-w-[180px] truncate">
                      <div className="text-[#F1F5F9] truncate">{row.assignedName || '—'}</div>
                      <div className="text-[#94A3B8] truncate">{row.department}</div>
                    </td>
                    <td className="py-2 px-3 text-[#94A3B8]">
                      {[
                        row.isLost ? tr('Perdida', 'Lost', '遗失') : '',
                        row.isWarranty ? tr('Garantía', 'Warranty', '保修') : '',
                        row.isLeader ? tr('Líder', 'Leader', '主管') : '',
                      ]
                        .filter(Boolean)
                        .join(', ') || '—'}
                    </td>
                    <td className="py-2 px-3">
                      {row.validationState === 'VALIDO' && (
                        <span className="text-emerald-400 font-medium">{tr('Válido', 'Valid', '有效')}</span>
                      )}
                      {row.validationState === 'CONFLICTO_EXISTENTE' && (
                        <div>
                          <span className="text-amber-400 font-medium">{tr('Ya existe', 'Already exists', '已存在')}</span>
                          {row.diffFields && row.diffFields.length > 0 && (
                            <div className="text-[11px] text-[#94A3B8] truncate max-w-[180px]" title={row.diffFields.join(' | ')}>
                              {row.diffFields.join(' · ')}
                            </div>
                          )}
                        </div>
                      )}
                      {(row.validationState === 'ERROR' || row.validationState === 'DUPLICADO_ARCHIVO') && (
                        <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {row.errors.join('; ')}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      {row.validationState === 'ERROR' || row.validationState === 'DUPLICADO_ARCHIVO' ? (
                        <span className="text-[#64748B]">{tr('Omitido', 'Skipped', '已跳过')}</span>
                      ) : row.validationState === 'CONFLICTO_EXISTENTE' ? (
                        <select
                          value={row.action}
                          onChange={(e) => updateRowAction(row.rowIndex, e.target.value as ImportPreviewRow['action'])}
                          className="rounded bg-[#0B1324] border border-[#334155] px-2 py-1 text-xs text-[#F1F5F9]"
                        >
                          <option value="OMITIR">{tr('Omitir', 'Skip', '跳过')}</option>
                          <option value="ACTUALIZAR">{tr('Actualizar', 'Update', '更新')}</option>
                        </select>
                      ) : (
                        <select
                          value={row.action}
                          onChange={(e) => updateRowAction(row.rowIndex, e.target.value as ImportPreviewRow['action'])}
                          className="rounded bg-[#0B1324] border border-[#334155] px-2 py-1 text-xs text-[#F1F5F9]"
                        >
                          <option value="IMPORTAR">{tr('Importar', 'Import', '导入')}</option>
                          <option value="OMITIR">{tr('Omitir', 'Skip', '跳过')}</option>
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredPreview.length > 200 && (
            <p className="text-xs text-[#94A3B8]">
              {tr(
                `Mostrando las primeras 200 filas de ${filteredPreview.length}. Todas las filas seleccionadas se procesarán al confirmar.`,
                `Showing first 200 of ${filteredPreview.length} rows. All selected rows will be processed on confirm.`,
                `当前显示前 200 行（共 ${filteredPreview.length} 行）。确认后将处理所有选中行。`
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
