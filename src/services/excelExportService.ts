import ExcelJS from 'exceljs';
import {
  computeMissingCedulaAlert,
  computeMissingPhotoAlert,
  type DashboardStats,
  type InventoryHistoryEvent,
  type Language,
  type LaptopAsset,
  type LoanRecord,
  type MaintenanceExpedition,
  type WarrantyRecord,
} from '../types';
import type {
  GeneratedDocumentRecord,
  IncidentRecord,
  LeaderHistoryRecord,
  PhysicalAuditRecord,
  PhysicalCountSession,
  TeleworkHistoryRecord,
} from '../types/extended';
import { getActiveSessionSync } from './authService';
import { formatNicaraguaDateTime, getNicaraguaDateStamp } from './clockService';
import { appendHistoryEvent } from './inventoryService';
import { extractShortModel } from './validationService';

const PROJECT_LOGO_PATH = '/assets/aistudio/image_0282b765.png';

const COLOR_NAVY = 'FF0F2942';
const COLOR_BLUE = 'FF1D4ED8';
const COLOR_SUBTITLE = 'FFDBEAFE';
const COLOR_META_BG = 'FFE2E8F0';
const COLOR_META_TEXT = 'FF0F172A';
const COLOR_WHITE = 'FFFFFFFF';
const COLOR_ZEBRA = 'FFF1F5F9';
const COLOR_BORDER = 'FFCBD5E1';
const COLOR_SECTION_BG = 'FFDBEAFE';
const COLOR_SECTION_TEXT = 'FF1E3A8A';

type LangTuple = [es: string, en: string, zh: string, zhtw: string];

function L(lang: Language, t: LangTuple): string {
  switch (lang) {
    case 'EN':
      return t[1];
    case 'ZH':
      return t[2];
    case 'ZH-TW':
      return t[3];
    case 'ES':
    default:
      return t[0];
  }
}

function yesNo(val: boolean, lang: Language): string {
  return val
    ? L(lang, ['SÍ', 'YES', '是', '是'])
    : L(lang, ['NO', 'NO', '否', '否']);
}

function statusLabel(status: string, lang: Language): string {
  const s = (status || '').toUpperCase();
  if (s === 'ASIGNADO') return L(lang, ['ASIGNADO', 'ASSIGNED', '已分配', '已分配']);
  if (s === 'DISPONIBLE') return L(lang, ['DISPONIBLE', 'AVAILABLE', '可用', '可用']);
  if (s === 'MANTENIMIENTO_INTERIOR') {
    return L(lang, ['MANTENIMIENTO INTERIOR', 'INTERNAL MAINTENANCE', '内部维修', '內部維修']);
  }
  return status.replace(/_/g, ' ');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(buffer).toString('base64');
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

let cachedLogoBase64: string | null | undefined;

export async function loadProjectLogoBase64(): Promise<string | undefined> {
  if (cachedLogoBase64 !== undefined) return cachedLogoBase64 || undefined;
  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return undefined;
  }
  try {
    const res = await fetch(PROJECT_LOGO_PATH);
    if (!res.ok) {
      cachedLogoBase64 = null;
      return undefined;
    }
    const buf = await res.arrayBuffer();
    cachedLogoBase64 = arrayBufferToBase64(buf);
    return cachedLogoBase64;
  } catch {
    cachedLogoBase64 = null;
    return undefined;
  }
}

function getOperatorDisplay(): string {
  try {
    const session = getActiveSessionSync();
    if (session) return `${session.fullName} (${session.role})`;
  } catch {
    // Ignore when run outside browser session context
  }
  return 'INVENTARIO CC-GLOBAL';
}

export interface CorporateSheetSpec {
  name: string;
  title?: string;
  subtitle?: string;
  headers?: string[];
  rows?: (string | number | boolean | null | undefined)[][];
  summarySections?: {
    title: string;
    headers?: [string, string];
    rows: [string, string | number][];
  }[];
  minColWidths?: number[];
  maxColWidth?: number;
  columnAlignments?: ('left' | 'center' | 'right')[];
  statusColumns?: number[]; // 0-indexed column numbers for semantic color styling
}

export interface CorporateWorkbookOptions {
  reportTitle: string;
  subtitle: string;
  language: Language;
  operatorName?: string;
  generatedAt?: Date | string;
  logoBase64?: string;
  sheets: CorporateSheetSpec[];
}

function safeSheetName(name: string, used: Set<string>): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
  let candidate = cleaned;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${n}`;
    candidate = cleaned.slice(0, 31 - suffix.length) + suffix;
    n++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function applyThinBorder(cell: ExcelJS.Cell) {
  cell.border = {
    top: { style: 'thin', color: { argb: COLOR_BORDER } },
    left: { style: 'thin', color: { argb: COLOR_BORDER } },
    bottom: { style: 'thin', color: { argb: COLOR_BORDER } },
    right: { style: 'thin', color: { argb: COLOR_BORDER } },
  };
}

function applySemanticStyle(cell: ExcelJS.Cell, raw: string) {
  const v = raw.trim().toUpperCase();
  const palette: { bg: string; fg: string } | null =
    v === 'ASIGNADO' || v === 'ASSIGNED' || v === '已分配' || v === 'ACTIVO' || v === 'ACTIVE' || v === 'ACTIVA' || v === 'COINCIDENCIA' || v === 'ENCONTRADO' || v === 'DEVUELTO' || v === 'RECUPERADA' || v === 'CERRADO' || v === 'CERRADA' || v === 'REPARADO' || v === 'VIGENTE'
      ? { bg: 'FFDCFCE7', fg: 'FF166534' }
      : v === 'DISPONIBLE' || v === 'AVAILABLE' || v === '可用'
      ? { bg: 'FFDBEAFE', fg: 'FF1E40AF' }
      : v === 'MANTENIMIENTO INTERIOR' || v === 'MANTENIMIENTO_INTERIOR' || v === 'INTERNAL MAINTENANCE' || v === '内部维修' || v === '內部維修' || v === 'EN_REPARACION' || v === 'EN_DIAGNOSTICO' || v === 'PENDIENTE_REPUESTO' || v === 'POR_VENCER' || v === 'UBICACION_DIFERENTE'
      ? { bg: 'FFFEF3C7', fg: 'FF92400E' }
      : v === 'VENCIDO' || v === 'VENCIDA' || v === 'NO_REPARABLE' || v === 'NO_ENCONTRADO' || v === 'NO_REGISTRADO' || v === 'REPORTADA' || v === 'ALTA' || v === 'CRITICA' || v === 'PERDIDA' || v === 'SÍ' || v === 'YES'
      ? v === 'SÍ' || v === 'YES'
        ? { bg: 'FFE0F2FE', fg: 'FF0369A1' }
        : { bg: 'FFFEE2E2', fg: 'FF991B1B' }
      : v === 'NO' || v === '否'
      ? { bg: 'FFF8FAFC', fg: 'FF64748B' }
      : null;

  if (palette) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.bg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: palette.fg } };
  }
}

function columnNumberToLetter(col: number): string {
  let result = '';
  let n = col;
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function addCorporateBanner(
  ws: ExcelJS.Worksheet,
  wb: ExcelJS.Workbook,
  colCount: number,
  options: {
    reportTitle: string;
    subtitle: string;
    language: Language;
    operatorName: string;
    generatedStr: string;
    logoId?: number;
  }
) {
  const spanCols = Math.max(2, colCount);
  const lastLetter = columnNumberToLetter(spanCols);
  const startColLetter = options.logoId !== undefined ? 'B' : 'A';
  const mergeStart = spanCols >= 3 && options.logoId !== undefined ? 'B' : 'A';

  ws.mergeCells(`${mergeStart}1:${lastLetter}1`);
  ws.mergeCells(`${mergeStart}2:${lastLetter}2`);
  ws.mergeCells(`${mergeStart}3:${lastLetter}3`);

  if (mergeStart === 'B') {
    ws.mergeCells('A1:A3');
    const logoCell = ws.getCell('A1');
    logoCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NAVY } };
    logoCell.alignment = { vertical: 'middle', horizontal: 'center' };
  }

  const row1 = ws.getRow(1);
  const row2 = ws.getRow(2);
  const row3 = ws.getRow(3);
  row1.height = 28;
  row2.height = 20;
  row3.height = 19;

  const c1 = ws.getCell(`${startColLetter === 'B' && spanCols >= 3 ? 'B' : 'A'}1`);
  c1.value = 'INVENTARIO CC-GLOBAL';
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NAVY } };
  c1.font = { name: 'Calibri', size: 15, bold: true, color: { argb: COLOR_WHITE } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const c2 = ws.getCell(`${mergeStart}2`);
  c2.value = `Global Comunicaciones — ${options.reportTitle}${options.subtitle ? ` · ${options.subtitle}` : ''}`;
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NAVY } };
  c2.font = { name: 'Calibri', size: 10, bold: false, color: { argb: COLOR_SUBTITLE } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const c3 = ws.getCell(`${mergeStart}3`);
  c3.value = `${L(options.language, ['Generado (America/Managua)', 'Generated (America/Managua)', '生成时间 (America/Managua)', '產生時間 (America/Managua)'])}: ${options.generatedStr}   |   ${L(options.language, ['Usuario', 'User', '操作用户', '操作使用者'])}: ${options.operatorName}`;
  c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_META_BG } };
  c3.font = { name: 'Calibri', size: 9, bold: true, color: { argb: COLOR_META_TEXT } };
  c3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  applyThinBorder(c3);

  // Add subtle bottom spacer row
  ws.getRow(4).height = 8;

  if (options.logoId !== undefined && spanCols >= 3) {
    ws.addImage(options.logoId, {
      tl: { col: 0.12, row: 0.12 },
      ext: { width: 56, height: 56 },
    });
  }
  void wb;
}

/**
 * Pure workbook builder returning an `.xlsx` ArrayBuffer.
 * Safe to invoke directly in Node unit tests without DOM APIs.
 */
export async function buildCorporateWorkbookBuffer(
  options: CorporateWorkbookOptions
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'INVENTARIO CC-GLOBAL';
  wb.company = 'Global Comunicaciones';
  wb.created = new Date();

  let logoId: number | undefined;
  if (options.logoBase64) {
    try {
      logoId = wb.addImage({
        base64: options.logoBase64,
        extension: 'png',
      });
    } catch {
      logoId = undefined;
    }
  }

  const generatedStr = formatNicaraguaDateTime(options.generatedAt || new Date());
  const operatorName = options.operatorName || getOperatorDisplay();
  const usedNames = new Set<string>();

  for (const spec of options.sheets) {
    const ws = wb.addWorksheet(safeSheetName(spec.name, usedNames), {
      properties: { defaultRowHeight: 19 },
    });

    if (spec.summarySections && spec.summarySections.length > 0) {
      const colCount = 3;
      addCorporateBanner(ws, wb, colCount, {
        reportTitle: spec.title || options.reportTitle,
        subtitle: spec.subtitle || options.subtitle,
        language: options.language,
        operatorName,
        generatedStr,
        logoId,
      });

      let r = 5;
      for (const section of spec.summarySections) {
        ws.mergeCells(`A${r}:C${r}`);
        const secCell = ws.getCell(`A${r}`);
        secCell.value = section.title;
        secCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_SECTION_BG } };
        secCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLOR_SECTION_TEXT } };
        secCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(r).height = 22;
        applyThinBorder(secCell);
        r++;

        if (section.headers) {
          ws.mergeCells(`A${r}:B${r}`);
          const hLabel = ws.getCell(`A${r}`);
          hLabel.value = section.headers[0];
          hLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BLUE } };
          hLabel.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_WHITE } };
          hLabel.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
          applyThinBorder(hLabel);
          const hVal = ws.getCell(`C${r}`);
          hVal.value = section.headers[1];
          hVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BLUE } };
          hVal.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_WHITE } };
          hVal.alignment = { vertical: 'middle', horizontal: 'center' };
          applyThinBorder(hVal);
          ws.getRow(r).height = 21;
          r++;
        }

        section.rows.forEach(([label, val], idx) => {
          ws.mergeCells(`A${r}:B${r}`);
          const bg = idx % 2 === 0 ? COLOR_WHITE : COLOR_ZEBRA;
          const lc = ws.getCell(`A${r}`);
          lc.value = label;
          lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
          lc.font = { name: 'Calibri', size: 10, color: { argb: COLOR_META_TEXT } };
          lc.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
          applyThinBorder(lc);

          const vc = ws.getCell(`C${r}`);
          vc.value = val;
          vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
          vc.font = { name: 'Calibri', size: 10, bold: typeof val === 'number', color: { argb: COLOR_META_TEXT } };
          vc.alignment = { vertical: 'middle', horizontal: typeof val === 'number' ? 'right' : 'left' };
          applyThinBorder(vc);
          ws.getRow(r).height = 19;
          r++;
        });
        r++;
      }

      ws.getColumn(1).width = logoId !== undefined ? 12 : 24;
      ws.getColumn(2).width = 36;
      ws.getColumn(3).width = 22;
      continue;
    }

    const headers = spec.headers || [];
    const dataRows = spec.rows || [];
    const colCount = Math.max(1, headers.length);

    addCorporateBanner(ws, wb, colCount, {
      reportTitle: spec.title || options.reportTitle,
      subtitle: spec.subtitle || options.subtitle,
      language: options.language,
      operatorName,
      generatedStr,
      logoId,
    });

    const headerRowIdx = 5;
    const headerRow = ws.getRow(headerRowIdx);
    headerRow.height = 26;
    headers.forEach((h, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = h;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BLUE } };
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_WHITE } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      applyThinBorder(cell);
    });

    const statusColSet = new Set(spec.statusColumns || []);
    const colWidths = headers.map((h, i) =>
      Math.max(spec.minColWidths?.[i] || 11, Math.min(h.length + 4, 30))
    );
    if (logoId !== undefined && colWidths.length >= 1) {
      colWidths[0] = Math.max(colWidths[0], 12);
    }

    dataRows.forEach((rowVals, rIdx) => {
      const excelRow = ws.getRow(headerRowIdx + 1 + rIdx);
      excelRow.height = 20;
      const bg = rIdx % 2 === 0 ? COLOR_WHITE : COLOR_ZEBRA;

      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const val = rowVals[cIdx];
        const cell = excelRow.getCell(cIdx + 1);
        const normalized = val === null || val === undefined ? '' : val;
        cell.value = normalized;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.font = { name: 'Calibri', size: 10, color: { argb: COLOR_META_TEXT } };
        const align =
          spec.columnAlignments?.[cIdx] ||
          (typeof normalized === 'number' ? 'right' : 'left');
        cell.alignment = { vertical: 'middle', horizontal: align, wrapText: false };
        applyThinBorder(cell);

        if (statusColSet.has(cIdx) && typeof normalized === 'string') {
          applySemanticStyle(cell, normalized);
        }

        const len = String(normalized).length + 3;
        if (len > colWidths[cIdx]) {
          colWidths[cIdx] = len;
        }
      }
    });

    const maxW = spec.maxColWidth || 54;
    colWidths.forEach((w, i) => {
      ws.getColumn(i + 1).width = Math.min(Math.max(w, 10), maxW);
    });

    const lastRowIdx = Math.max(headerRowIdx, headerRowIdx + dataRows.length);
    ws.autoFilter = {
      from: { row: headerRowIdx, column: 1 },
      to: { row: lastRowIdx, column: colCount },
    };
    ws.views = [{ state: 'frozen', ySplit: headerRowIdx }];
  }

  return wb.xlsx.writeBuffer();
}

function downloadWorkbookBlob(buffer: ArrayBuffer, fileName: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function generateAndDownload(
  fileName: string,
  options: Omit<CorporateWorkbookOptions, 'logoBase64' | 'operatorName'>,
  auditDescription: string,
  auditCount: number
): Promise<string> {
  const logoBase64 = await loadProjectLogoBase64();
  const operatorName = getOperatorDisplay();
  const buffer = await buildCorporateWorkbookBuffer({
    ...options,
    operatorName,
    logoBase64,
  });
  downloadWorkbookBlob(buffer, fileName);

  try {
    await appendHistoryEvent({
      assetId: '__SYSTEM__',
      eventType: 'EXPORTACION',
      description: `${auditDescription} (${fileName}, ${auditCount} registros).`,
      metadata: { fileName, count: auditCount, reportTitle: options.reportTitle },
    });
  } catch {
    // Non-blocking audit log
  }

  return fileName;
}

function slug(value: string): string {
  return value
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);
}

export async function exportInventoryToExcel(
  assets: LaptopAsset[],
  contextLabel = 'General',
  language: Language = 'ES'
): Promise<string> {
  const statusCounts = {
    ASIGNADO: 0,
    DISPONIBLE: 0,
    MANTENIMIENTO_INTERIOR: 0,
  };
  let loaned = 0;
  let warranty = 0;
  let telework = 0;
  let leaders = 0;
  let lost = 0;
  let missingPhoto = 0;
  let missingCedula = 0;
  const brandMap = new Map<string, number>();
  const modelMap = new Map<string, number>();

  for (const a of assets) {
    statusCounts[a.primaryStatus]++;
    if (a.isLoaned) loaned++;
    if (a.isWarranty) warranty++;
    if (a.telework?.isActive) telework++;
    if (a.isLeader) leaders++;
    if (a.isLost) lost++;
    if (computeMissingPhotoAlert(a)) missingPhoto++;
    if (computeMissingCedulaAlert(a)) missingCedula++;
    brandMap.set(a.brand || 'Sin marca', (brandMap.get(a.brand || 'Sin marca') || 0) + 1);
    const shortModel = extractShortModel(a.exactModel);
    modelMap.set(shortModel, (modelMap.get(shortModel) || 0) + 1);
  }

  const headers = [
    L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
    L(language, ['Serial', 'Serial', '序列号', '序號']),
    L(language, ['Marca', 'Brand', '品牌', '品牌']),
    L(language, ['Modelo', 'Model', '型号', '型號']),
    L(language, ['Estado', 'Status', '状态', '狀態']),
    L(language, ['Asociado', 'Collaborator', '员工姓名', '員工姓名']),
    L(language, ['Cédula', 'National ID', '身份证号', '身分證號']),
    L(language, ['Departamento', 'Department', '部门', '部門']),
    L(language, ['Préstamo', 'Loaned', '借出', '借出']),
    L(language, ['Garantía', 'Warranty', '保修', '保固']),
    L(language, ['Teletrabajo', 'Telework', '远程办公', '遠距辦公']),
    L(language, ['Líder', 'Leader', '主管', '主管']),
    L(language, ['Perdida', 'Lost', '遗失', '遺失']),
    L(language, ['Falta Foto', 'Missing Photo', '缺照片', '缺照片']),
    L(language, ['Falta Cédula', 'Missing ID', '缺证件', '缺證件']),
    L(language, ['IP', 'IP', 'IP地址', 'IP位址']),
    L(language, ['Ubicación', 'Location', '位置', '位置']),
    L(language, ['Comentarios', 'Comments', '备注', '備註']),
    L(language, ['Actualizado', 'Updated', '更新时间', '更新時間']),
  ];

  const rows = assets.map((a) => [
    a.consecutiveNumber,
    a.serial.toUpperCase(),
    a.brand,
    a.exactModel,
    statusLabel(a.primaryStatus, language),
    a.assignedUser?.fullName || (a.isLoaned && a.loanDetails ? `Préstamo: ${a.loanDetails.borrowerName}` : ''),
    a.assignedUser?.cedula || a.loanDetails?.borrowerCedula || '',
    a.assignedUser?.department || a.loanDetails?.borrowerDepartment || '',
    yesNo(a.isLoaned, language),
    yesNo(a.isWarranty, language),
    yesNo(Boolean(a.telework?.isActive), language),
    yesNo(a.isLeader, language),
    yesNo(a.isLost, language),
    yesNo(computeMissingPhotoAlert(a), language),
    yesNo(computeMissingCedulaAlert(a), language),
    a.ipAddress || '',
    a.location || '',
    [a.roujiComment, a.internalNotes].filter(Boolean).join(' | '),
    formatNicaraguaDateTime(a.updatedAt),
  ]);

  const fileName = `Inventario_CC_Global_${slug(contextLabel) ? `${slug(contextLabel)}_` : ''}${getNicaraguaDateStamp()}.xlsx`;

  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Reporte de Inventario', 'Inventory Report', '设备库存报告', '設備庫存報告']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Detalle', 'Detail', '明细', '明細']),
          headers,
          rows,
          statusColumns: [4, 8, 9, 10, 11, 12, 13, 14],
          columnAlignments: [
            'center', 'left', 'left', 'left', 'center', 'left', 'left', 'left',
            'center', 'center', 'center', 'center', 'center', 'center', 'center',
            'center', 'left', 'left', 'center',
          ],
          minColWidths: [12, 20, 12, 32, 22, 28, 18, 22, 10, 10, 12, 9, 10, 12, 12, 14, 18, 30, 20],
        },
        {
          name: L(language, ['Resumen', 'Summary', '汇总', '彙總']),
          summarySections: [
            {
              title: L(language, ['Información del Reporte', 'Report Information', '报告信息', '報告資訊']),
              rows: [
                [L(language, ['Contexto / Filtro', 'Context / Filter', '视图/筛选', '檢視/篩選']), contextLabel],
                [L(language, ['Total de Equipos Exportados', 'Total Exported Assets', '导出设备总数', '匯出設備總數']), assets.length],
              ],
            },
            {
              title: L(language, ['Distribución por Estado Principal', 'Distribution by Primary Status', '主状态分布', '主狀態分佈']),
              headers: [L(language, ['Estado', 'Status', '状态', '狀態']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [statusLabel('ASIGNADO', language), statusCounts.ASIGNADO],
                [statusLabel('DISPONIBLE', language), statusCounts.DISPONIBLE],
                [statusLabel('MANTENIMIENTO_INTERIOR', language), statusCounts.MANTENIMIENTO_INTERIOR],
              ],
            },
            {
              title: L(language, ['Indicadores Independientes', 'Independent Indicators', '独立指标', '獨立指標']),
              headers: [L(language, ['Indicador', 'Indicator', '指标', '指標']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Préstamo', 'Loaned', '借出', '借出']), loaned],
                [L(language, ['Garantía', 'Warranty', '保修', '保固']), warranty],
                [L(language, ['Teletrabajo', 'Telework', '远程办公', '遠距辦公']), telework],
                [L(language, ['Líder', 'Leader', '主管', '主管']), leaders],
                [L(language, ['Perdida', 'Lost', '遗失', '遺失']), lost],
                [L(language, ['Falta Foto', 'Missing Photo', '缺照片', '缺照片']), missingPhoto],
                [L(language, ['Falta Cédula', 'Missing ID', '缺证件', '缺證件']), missingCedula],
              ],
            },
            {
              title: L(language, ['Distribución por Marca', 'Distribution by Brand', '品牌分布', '品牌分佈']),
              headers: [L(language, ['Marca', 'Brand', '品牌', '品牌']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: Array.from(brandMap.entries()).sort((a, b) => b[1] - a[1]),
            },
            {
              title: L(language, ['Distribución por Modelo (Top 30)', 'Distribution by Model (Top 30)', '型号分布 (前30)', '型號分佈 (前30)']),
              headers: [L(language, ['Modelo', 'Model', '型号', '型號']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: Array.from(modelMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 30),
            },
          ],
        },
      ],
    },
    `Exportación Excel corporativa de inventario (${contextLabel})`,
    assets.length
  );
}

export async function exportLoansToExcel(
  loans: LoanRecord[],
  language: Language = 'ES',
  contextLabel = 'Préstamos'
): Promise<string> {
  const activeCount = loans.filter((l) => l.status === 'ACTIVO').length;
  const returnedCount = loans.filter((l) => l.status === 'DEVUELTO').length;
  const fileName = `CC_Global_Prestamos_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Reporte de Préstamos', 'Loans Report', '设备借出报告', '設備借出報告']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Detalle', 'Detail', '明细', '明細']),
          headers: [
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Modelo', 'Model', '型号', '型號']),
            L(language, ['Beneficiario', 'Borrower', '借用人', '借用人']),
            L(language, ['Cédula', 'National ID', '身份证号', '身分證號']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
            L(language, ['Tipo', 'Type', '类型', '類型']),
            L(language, ['Estado', 'Status', '状态', '狀態']),
            L(language, ['Fecha Préstamo', 'Loan Date', '借出日期', '借出日期']),
            L(language, ['Devolución Prevista', 'Expected Return', '预计归还', '預計歸還']),
            L(language, ['Fecha Devolución', 'Returned At', '实际归还', '實際歸還']),
            L(language, ['Motivo', 'Reason', '原因', '原因']),
            L(language, ['Observaciones', 'Notes', '备注', '備註']),
          ],
          rows: loans.map((l) => [
            l.assetConsecutive,
            l.assetSerial,
            l.assetModel,
            l.borrowerName,
            l.borrowerCedula || '',
            l.borrowerDepartment || '',
            l.isExternal ? L(language, ['Externo', 'External', '外部', '外部']) : L(language, ['Interno', 'Internal', '内部', '內部']),
            l.status,
            formatNicaraguaDateTime(l.loanDate),
            l.expectedReturnDate,
            l.returnedAt ? formatNicaraguaDateTime(l.returnedAt) : '',
            l.reason || '',
            l.notes || '',
          ]),
          statusColumns: [7],
        },
        {
          name: L(language, ['Resumen', 'Summary', '汇总', '彙總']),
          summarySections: [
            {
              title: L(language, ['Indicadores de Préstamos', 'Loan Indicators', '借出指标', '借出指標']),
              headers: [L(language, ['Indicador', 'Indicator', '指标', '指標']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Total Exportado', 'Total Exported', '导出总数', '匯出總數']), loans.length],
                [L(language, ['Activos', 'Active', '进行中', '進行中']), activeCount],
                [L(language, ['Devueltos', 'Returned', '已归还', '已歸還']), returnedCount],
              ],
            },
          ],
        },
      ],
    },
    'Exportación Excel de préstamos',
    loans.length
  );
}

export async function exportWarrantiesToExcel(
  warranties: WarrantyRecord[],
  language: Language = 'ES',
  contextLabel = 'Garantías'
): Promise<string> {
  const byStatus = new Map<string, number>();
  for (const w of warranties) byStatus.set(w.processStatus, (byStatus.get(w.processStatus) || 0) + 1);
  const fileName = `CC_Global_Garantias_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Reporte de Garantías', 'Warranties Report', '保修报告', '保固報告']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Detalle', 'Detail', '明细', '明細']),
          headers: [
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Marca / Modelo', 'Brand / Model', '品牌/型号', '品牌/型號']),
            L(language, ['Proveedor', 'Provider', '供应商', '供應商']),
            L(language, ['Cobertura', 'Coverage', '保修类型', '保固類型']),
            L(language, ['Estado', 'Status', '状态', '狀態']),
            L(language, ['Inicio', 'Start Date', '开始日期', '開始日期']),
            L(language, ['Vencimiento', 'Expiration', '到期日期', '到期日期']),
            L(language, ['Factura', 'Invoice', '发票号', '發票號']),
            L(language, ['Reclamos', 'Claims', '理赔次数', '理賠次數']),
            L(language, ['Observaciones', 'Observations', '备注', '備註']),
          ],
          rows: warranties.map((w) => [
            w.assetConsecutive,
            w.assetSerial,
            `${w.brand} ${w.exactModel}`,
            w.provider,
            w.coverageType,
            w.processStatus,
            w.startDate || '',
            w.expirationDate || '',
            w.invoiceNumber || '',
            w.claims?.length || 0,
            w.observations || '',
          ]),
          statusColumns: [5],
        },
        {
          name: L(language, ['Resumen', 'Summary', '汇总', '彙總']),
          summarySections: [
            {
              title: L(language, ['Distribución por Estado', 'Status Distribution', '状态分布', '狀態分佈']),
              headers: [L(language, ['Estado', 'Status', '状态', '狀態']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Total Exportado', 'Total Exported', '导出总数', '匯出總數']), warranties.length],
                ...Array.from(byStatus.entries()),
              ],
            },
          ],
        },
      ],
    },
    'Exportación Excel de garantías',
    warranties.length
  );
}

export async function exportMaintenanceToExcel(
  expeditions: MaintenanceExpedition[],
  language: Language = 'ES',
  contextLabel = 'Mantenimiento Interior'
): Promise<string> {
  const byStatus = new Map<string, number>();
  for (const e of expeditions) byStatus.set(e.status, (byStatus.get(e.status) || 0) + 1);
  const fileName = `CC_Global_Mantenimiento_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Mantenimiento Interior (M&G)', 'Internal Maintenance (M&G)', '内部维修 (M&G)', '內部維修 (M&G)']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Detalle', 'Detail', '明细', '明細']),
          headers: [
            L(language, ['Expediente', 'Case Code', '工单号', '工單號']),
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Marca / Modelo', 'Brand / Model', '品牌/型号', '品牌/型號']),
            L(language, ['Prioridad', 'Priority', '优先级', '優先級']),
            L(language, ['Estado', 'Status', '状态', '狀態']),
            L(language, ['Técnico', 'Technician', '技术员', '技術員']),
            L(language, ['Entregado por', 'Delivered By', '送修人', '送修人']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
            L(language, ['Fecha Ingreso', 'Intake Date', '送修日期', '送修日期']),
            L(language, ['Falla Reportada', 'Issue', '故障描述', '故障描述']),
            L(language, ['Resultado Cierre', 'Closure Outcome', '结案结果', '結案結果']),
          ],
          rows: expeditions.map((e) => [
            e.expeditionCode,
            e.assetConsecutive,
            e.assetSerial,
            `${e.brand} ${e.exactModel}`,
            e.priority,
            e.status,
            e.assignedTechnician || '',
            e.deliveredByName || '',
            e.department || '',
            formatNicaraguaDateTime(e.intakeDate),
            e.problemDescription || e.intakeReason || '',
            e.closure?.outcome || '',
          ]),
          statusColumns: [4, 5, 11],
        },
        {
          name: L(language, ['Resumen', 'Summary', '汇总', '彙總']),
          summarySections: [
            {
              title: L(language, ['Resumen de Expedientes', 'Case Summary', '工单汇总', '工單彙總']),
              headers: [L(language, ['Estado', 'Status', '状态', '狀態']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Total Exportado', 'Total Exported', '导出总数', '匯出總數']), expeditions.length],
                ...Array.from(byStatus.entries()),
              ],
            },
          ],
        },
      ],
    },
    'Exportación Excel de mantenimiento interior',
    expeditions.length
  );
}

export async function exportIncidentsToExcel(
  incidents: IncidentRecord[],
  language: Language = 'ES',
  contextLabel = 'Equipos Perdidos'
): Promise<string> {
  const byStatus = new Map<string, number>();
  for (const i of incidents) byStatus.set(i.status, (byStatus.get(i.status) || 0) + 1);
  const fileName = `CC_Global_Equipos_Perdidos_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Equipos Perdidos e Incidencias', 'Lost Equipment & Incidents', '遗失设备与事件', '遺失設備與事件']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Detalle', 'Detail', '明细', '明細']),
          headers: [
            L(language, ['Código', 'Code', '编号', '編號']),
            L(language, ['Consecutivo', 'Consecutive', '设备编号', '設備編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Marca / Modelo', 'Brand / Model', '品牌/型号', '品牌/型號']),
            L(language, ['Estado', 'Status', '状态', '狀態']),
            L(language, ['Fecha Reporte', 'Reported At', '上报日期', '上報日期']),
            L(language, ['Reportado por', 'Reported By', '上报人', '上報人']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
            L(language, ['Última Ubicación', 'Last Location', '最后位置', '最後位置']),
            L(language, ['Motivo', 'Reason', '原因', '原因']),
            L(language, ['Denuncia', 'Police Report', '报案号', '報案號']),
            L(language, ['Observaciones', 'Observations', '备注', '備註']),
          ],
          rows: incidents.map((i) => [
            i.incidentCode,
            i.assetConsecutive,
            i.assetSerial,
            `${i.brand} ${i.exactModel}`,
            i.status,
            formatNicaraguaDateTime(i.reportedAt),
            i.reportedByName,
            i.department,
            i.lastKnownLocation,
            i.reason,
            i.policeReportNumber || '',
            i.observations || '',
          ]),
          statusColumns: [4],
        },
        {
          name: L(language, ['Resumen', 'Summary', '汇总', '彙總']),
          summarySections: [
            {
              title: L(language, ['Incidencias por Estado', 'Incidents by Status', '按状态统计', '按狀態統計']),
              headers: [L(language, ['Estado', 'Status', '状态', '狀態']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Total Exportado', 'Total Exported', '导出总数', '匯出總數']), incidents.length],
                ...Array.from(byStatus.entries()),
              ],
            },
          ],
        },
      ],
    },
    'Exportación Excel de equipos perdidos',
    incidents.length
  );
}

export async function exportTeleworkToExcel(
  assets: LaptopAsset[],
  history: TeleworkHistoryRecord[],
  language: Language = 'ES',
  contextLabel = 'Teletrabajo'
): Promise<string> {
  const fileName = `CC_Global_Teletrabajo_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Reporte de Teletrabajo', 'Telework Report', '远程办公报告', '遠距辦公報告']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Activos', 'Active', '当前有效', '目前有效']),
          headers: [
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Colaborador', 'Collaborator', '员工', '員工']),
            L(language, ['Cédula', 'National ID', '身份证号', '身分證號']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
            L(language, ['Tipo', 'Type', '类型', '類型']),
            L(language, ['Indefinido', 'Indefinite', '无限期', '無限期']),
            L(language, ['Inicio', 'Start Date', '开始', '開始']),
            L(language, ['Fin', 'End Date', '结束', '結束']),
            L(language, ['Referencia', 'Reference', '授权编号', '授權編號']),
            L(language, ['Notas', 'Notes', '备注', '備註']),
          ],
          rows: assets.map((a) => [
            a.consecutiveNumber,
            a.serial,
            a.telework.externalCollaborator?.fullName || a.assignedUser?.fullName || '',
            a.telework.externalCollaborator?.cedula || a.assignedUser?.cedula || '',
            a.telework.externalCollaborator?.department || a.assignedUser?.department || '',
            a.telework.authorizationType || 'ESTANDAR',
            yesNo(Boolean(a.telework.isIndefinite), language),
            a.telework.startDate ? formatNicaraguaDateTime(a.telework.startDate) : '',
            a.telework.isIndefinite
              ? L(language, ['INDEFINIDA', 'INDEFINITE', '无限期', '無限期'])
              : a.telework.endDate
              ? formatNicaraguaDateTime(a.telework.endDate)
              : '',
            a.telework.authorizationReference || '',
            a.telework.notes || '',
          ]),
          statusColumns: [6],
        },
        {
          name: L(language, ['Historial', 'History', '历史记录', '歷史紀錄']),
          headers: [
            L(language, ['Fecha', 'Date', '日期', '日期']),
            L(language, ['Acción', 'Action', '操作', '操作']),
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Colaborador', 'Collaborator', '员工', '員工']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
            L(language, ['Referencia', 'Reference', '授权编号', '授權編號']),
            L(language, ['Responsable', 'Actor', '操作人', '操作人']),
            L(language, ['Motivo', 'Reason', '原因', '原因']),
          ],
          rows: history.map((h) => [
            formatNicaraguaDateTime(h.timestamp),
            h.action,
            h.assetConsecutive,
            h.assetSerial,
            h.employeeName,
            h.department,
            h.authorizationReference || '',
            h.actor.fullName,
            h.reason || h.observations || '',
          ]),
        },
      ],
    },
    'Exportación Excel de teletrabajo',
    assets.length
  );
}

export interface CollaboratorExportRow {
  fullName: string;
  cedula: string;
  department: string;
  position?: string;
  employmentStatus: string;
  assetsCount: number;
  assetsSummary: string;
  hasPhoto: boolean;
  hasValidCedula: boolean;
  hasTelework: boolean;
  isLeader: boolean;
}

export async function exportCollaboratorsToExcel(
  rows: CollaboratorExportRow[],
  language: Language = 'ES',
  contextLabel = 'Colaboradores'
): Promise<string> {
  const missingPhoto = rows.filter((r) => !r.hasPhoto).length;
  const missingCedula = rows.filter((r) => !r.hasValidCedula).length;
  const fileName = `CC_Global_Colaboradores_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Reporte de Colaboradores', 'Collaborators Report', '员工档案报告', '員工檔案報告']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Detalle', 'Detail', '明细', '明細']),
          headers: [
            L(language, ['Nombre', 'Full Name', '姓名', '姓名']),
            L(language, ['Cédula', 'National ID', '身份证号', '身分證號']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
            L(language, ['Cargo', 'Position', '职位', '職位']),
            L(language, ['Estado', 'Status', '状态', '狀態']),
            L(language, ['Equipos', 'Assets', '设备数', '設備數']),
            L(language, ['Detalle Equipos', 'Assigned Assets', '已分配设备', '已分配設備']),
            L(language, ['Foto Completa', 'Photo OK', '有照片', '有照片']),
            L(language, ['Cédula Válida', 'ID Valid', '证件有效', '證件有效']),
            L(language, ['Teletrabajo', 'Telework', '远程办公', '遠距辦公']),
            L(language, ['Líder', 'Leader', '主管', '主管']),
          ],
          rows: rows.map((r) => [
            r.fullName,
            r.cedula || '',
            r.department || '',
            r.position || '',
            r.employmentStatus,
            r.assetsCount,
            r.assetsSummary,
            yesNo(r.hasPhoto, language),
            yesNo(r.hasValidCedula, language),
            yesNo(r.hasTelework, language),
            yesNo(r.isLeader, language),
          ]),
          statusColumns: [4, 7, 8, 9, 10],
        },
        {
          name: L(language, ['Indicadores', 'Indicators', '指标', '指標']),
          summarySections: [
            {
              title: L(language, ['Control de Expedientes', 'Dossier Control', '档案完整性', '檔案完整性']),
              headers: [L(language, ['Indicador', 'Indicator', '指标', '指標']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Total Colaboradores', 'Total Collaborators', '员工总数', '員工總數']), rows.length],
                [L(language, ['Sin Fotografía', 'Missing Photo', '缺少照片', '缺少照片']), missingPhoto],
                [L(language, ['Sin Cédula Válida', 'Missing Valid ID', '缺少有效证件', '缺少有效證件']), missingCedula],
              ],
            },
          ],
        },
      ],
    },
    'Exportación Excel de colaboradores',
    rows.length
  );
}

export async function exportLeadersToExcel(
  assets: LaptopAsset[],
  history: LeaderHistoryRecord[],
  language: Language = 'ES',
  contextLabel = 'Líderes'
): Promise<string> {
  const fileName = `CC_Global_Lideres_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Reporte de Líderes', 'Leaders Report', '主管设备报告', '主管設備報告']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Activos', 'Active', '当前主管', '目前主管']),
          headers: [
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Marca / Modelo', 'Brand / Model', '品牌/型号', '品牌/型號']),
            L(language, ['Líder', 'Leader', '主管', '主管']),
            L(language, ['Cédula', 'National ID', '身份证号', '身分證號']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
            L(language, ['Estado', 'Status', '状态', '狀態']),
            L(language, ['Teletrabajo', 'Telework', '远程办公', '遠距辦公']),
          ],
          rows: assets.map((a) => [
            a.consecutiveNumber,
            a.serial,
            `${a.brand} ${a.exactModel}`,
            a.assignedUser?.fullName || '',
            a.assignedUser?.cedula || '',
            a.assignedUser?.department || '',
            statusLabel(a.primaryStatus, language),
            yesNo(Boolean(a.telework?.isActive), language),
          ]),
          statusColumns: [6, 7],
        },
        {
          name: L(language, ['Historial', 'History', '历史记录', '歷史紀錄']),
          headers: [
            L(language, ['Fecha', 'Date', '日期', '日期']),
            L(language, ['Acción', 'Action', '操作', '操作']),
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Colaborador', 'Collaborator', '员工', '員工']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
            L(language, ['Motivo', 'Reason', '原因', '原因']),
            L(language, ['Operador', 'Operator', '操作人', '操作人']),
          ],
          rows: history.map((h) => [
            formatNicaraguaDateTime(h.timestamp),
            h.action,
            h.assetConsecutive,
            h.assetSerial,
            h.employeeName,
            h.department,
            h.reason,
            h.actor.fullName,
          ]),
        },
      ],
    },
    'Exportación Excel de líderes',
    assets.length
  );
}

export async function exportHistoryToExcel(
  events: InventoryHistoryEvent[],
  language: Language = 'ES',
  contextLabel = 'Historial y Auditoría'
): Promise<string> {
  const byType = new Map<string, number>();
  for (const e of events) byType.set(e.eventType, (byType.get(e.eventType) || 0) + 1);
  const fileName = `CC_Global_Historial_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Historial y Auditoría', 'History & Audit Log', '历史与审计日志', '歷史與稽核紀錄']),
      subtitle: contextLabel,
      language,
      sheets: [
        {
          name: L(language, ['Eventos', 'Events', '事件', '事件']),
          headers: [
            L(language, ['Fecha / Hora', 'Date / Time', '日期/时间', '日期/時間']),
            L(language, ['Tipo Evento', 'Event Type', '事件类型', '事件類型']),
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Descripción', 'Description', '描述', '描述']),
            L(language, ['Operador', 'Operator', '操作人', '操作人']),
            L(language, ['Rol', 'Role', '角色', '角色']),
            L(language, ['Edición Silenciosa', 'Silent Edit', '静默编辑', '靜默編輯']),
          ],
          rows: events.map((e) => [
            formatNicaraguaDateTime(e.timestamp),
            e.eventType,
            e.assetConsecutive ?? '',
            e.assetSerial || '',
            e.description,
            `${e.actorFullName} (${e.actorUsername})`,
            e.actorRole,
            yesNo(e.isSilentEdit, language),
          ]),
        },
        {
          name: L(language, ['Resumen', 'Summary', '汇总', '彙總']),
          summarySections: [
            {
              title: L(language, ['Eventos por Tipo', 'Events by Type', '按类型统计', '按類型統計']),
              headers: [L(language, ['Tipo', 'Type', '类型', '類型']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Total Eventos', 'Total Events', '事件总数', '事件總數']), events.length],
                ...Array.from(byType.entries()).sort((a, b) => b[1] - a[1]),
              ],
            },
          ],
        },
      ],
    },
    'Exportación Excel de historial y auditoría',
    events.length
  );
}

export async function exportPhysicalCountToExcel(
  session: PhysicalCountSession,
  language: Language = 'ES'
): Promise<string> {
  const fileName = `CC_Global_Conteo_${slug(session.sessionCode)}_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Conteo Físico', 'Physical Count', '实物盘点', '實物盤點']),
      subtitle: `${session.sessionCode} · ${session.name}`,
      language,
      sheets: [
        {
          name: L(language, ['Lecturas', 'Readings', '盘点读取', '盤點讀取']),
          headers: [
            '#',
            L(language, ['Entrada', 'Raw Input', '输入', '輸入']),
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Marca / Modelo', 'Brand / Model', '品牌/型号', '品牌/型號']),
            L(language, ['Resultado', 'Result', '结果', '結果']),
            L(language, ['Ubicación Esperada', 'Expected Location', '预期位置', '預期位置']),
            L(language, ['Ubicación Encontrada', 'Found Location', '实盘位置', '實盤位置']),
            L(language, ['Duplicado', 'Duplicate', '重复', '重複']),
            L(language, ['Observaciones', 'Observations', '备注', '備註']),
            L(language, ['Fecha', 'Timestamp', '时间', '時間']),
          ],
          rows: session.readings.map((r) => [
            r.readOrder,
            r.rawInput,
            r.consecutiveNumber ?? '',
            r.serial,
            [r.brand, r.exactModel].filter(Boolean).join(' '),
            r.result,
            r.expectedLocation || '',
            r.foundLocation || '',
            yesNo(r.isDuplicate, language),
            r.observations || '',
            formatNicaraguaDateTime(r.timestamp),
          ]),
          statusColumns: [5, 8],
        },
        {
          name: L(language, ['Esperados', 'Expected', '应盘清单', '應盤清單']),
          headers: [
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Marca / Modelo', 'Brand / Model', '品牌/型号', '品牌/型號']),
            L(language, ['Estado', 'Status', '状态', '狀態']),
            L(language, ['Ubicación Esperada', 'Expected Location', '预期位置', '預期位置']),
            L(language, ['Asociado', 'Assigned To', '分配员工', '分配員工']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
          ],
          rows: session.expectedAssets.map((a) => [
            a.consecutiveNumber,
            a.serial,
            `${a.brand} ${a.exactModel}`,
            statusLabel(a.primaryStatus, language),
            a.expectedLocation || '',
            a.assignedName || '',
            a.department || '',
          ]),
          statusColumns: [3],
        },
      ],
    },
    `Exportación Excel de conteo físico ${session.sessionCode}`,
    session.readings.length
  );
}

export async function exportPhysicalAuditToExcel(
  audit: PhysicalAuditRecord,
  language: Language = 'ES'
): Promise<string> {
  const resolved = audit.items.filter((i) => i.resolved).length;
  const byClass = new Map<string, number>();
  for (const i of audit.items) byClass.set(i.classification, (byClass.get(i.classification) || 0) + 1);
  const fileName = `CC_Global_Auditoria_${slug(audit.auditCode)}_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Auditoría Física', 'Physical Audit', '实物审计', '實物稽核']),
      subtitle: `${audit.auditCode} · ${audit.sessionName}`,
      language,
      sheets: [
        {
          name: L(language, ['Discrepancias', 'Discrepancies', '差异明细', '差異明細']),
          headers: [
            L(language, ['Código Auditoría', 'Audit Code', '审计编号', '稽核編號']),
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Marca / Modelo', 'Brand / Model', '品牌/型号', '品牌/型號']),
            L(language, ['Clasificación', 'Classification', '分类', '分類']),
            L(language, ['Ubicación Esperada', 'Expected Location', '预期位置', '預期位置']),
            L(language, ['Ubicación Encontrada', 'Found Location', '发现位置', '發現位置']),
            L(language, ['Resuelto', 'Resolved', '已解决', '已解決']),
            L(language, ['Acción Resolución', 'Resolution Action', '处理方式', '處理方式']),
            L(language, ['Notas Resolución', 'Resolution Notes', '处理备注', '處理備註']),
          ],
          rows: audit.items.map((item) => [
            audit.auditCode,
            item.consecutiveNumber ?? '',
            item.serial,
            [item.brand, item.exactModel].filter(Boolean).join(' '),
            item.classification,
            item.expectedLocation || '',
            item.foundLocation || '',
            yesNo(item.resolved, language),
            item.resolutionAction || '',
            item.resolutionNotes || '',
          ]),
          statusColumns: [4, 7],
        },
        {
          name: L(language, ['Resumen', 'Summary', '汇总', '彙總']),
          summarySections: [
            {
              title: L(language, ['Indicadores de Auditoría', 'Audit Indicators', '审计指标', '稽核指標']),
              headers: [L(language, ['Indicador', 'Indicator', '指标', '指標']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Total Ítems', 'Total Items', '总项数', '總項數']), audit.items.length],
                [L(language, ['Resueltos', 'Resolved', '已解决', '已解決']), resolved],
                [L(language, ['Pendientes', 'Pending', '待处理', '待處理']), audit.items.length - resolved],
                ...Array.from(byClass.entries()),
              ],
            },
          ],
        },
      ],
    },
    `Exportación Excel de auditoría física ${audit.auditCode}`,
    audit.items.length
  );
}

export async function exportDocumentsToExcel(
  docs: GeneratedDocumentRecord[],
  language: Language = 'ES'
): Promise<string> {
  const fileName = `CC_Global_Documentos_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Registro de Actas y Documentos', 'Documents & Releases Log', '文档与交接单日志', '文件與交接單紀錄']),
      subtitle: L(language, ['Trazabilidad de generación', 'Generation traceability', '生成追踪', '產生追蹤']),
      language,
      sheets: [
        {
          name: L(language, ['Documentos', 'Documents', '文档', '文件']),
          headers: [
            L(language, ['Código', 'Code', '编号', '編號']),
            L(language, ['Tipo', 'Type', '类型', '類型']),
            L(language, ['Consecutivo', 'Consecutive', '设备编号', '設備編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Colaborador', 'Collaborator', '员工', '員工']),
            L(language, ['Cédula', 'National ID', '身份证号', '身分證號']),
            L(language, ['Generado por', 'Generated By', '生成人', '產生人']),
            L(language, ['Fecha / Hora', 'Date / Time', '日期/时间', '日期/時間']),
            L(language, ['Notas', 'Notes', '备注', '備註']),
          ],
          rows: docs.map((d) => [
            d.documentCode,
            d.type,
            d.assetConsecutive ?? '',
            d.assetSerial || '',
            d.collaboratorName || '',
            d.collaboratorCedula || '',
            d.generatedBy.fullName,
            formatNicaraguaDateTime(d.generatedAt),
            d.notes || '',
          ]),
        },
      ],
    },
    'Exportación Excel de actas y documentos',
    docs.length
  );
}

export async function exportStatsReportToExcel(
  assets: LaptopAsset[],
  stats: DashboardStats,
  language: Language = 'ES'
): Promise<string> {
  const fileName = `CC_Global_Estadisticas_${getNicaraguaDateStamp()}.xlsx`;
  return generateAndDownload(
    fileName,
    {
      reportTitle: L(language, ['Estadísticas y Reportes', 'Statistics & Reports', '统计与报告', '統計與報告']),
      subtitle: L(language, ['Resumen ejecutivo del inventario', 'Executive inventory summary', '库存执行摘要', '庫存執行摘要']),
      language,
      sheets: [
        {
          name: L(language, ['Indicadores', 'Indicators', '指标', '指標']),
          summarySections: [
            {
              title: L(language, ['Estados Principales', 'Primary Statuses', '主状态', '主狀態']),
              headers: [L(language, ['Estado', 'Status', '状态', '狀態']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Total Equipos Activos', 'Total Active Assets', '有效设备总数', '有效設備總數']), stats.total],
                [statusLabel('ASIGNADO', language), stats.assigned],
                [statusLabel('DISPONIBLE', language), stats.available],
                [statusLabel('MANTENIMIENTO_INTERIOR', language), stats.maintenance],
              ],
            },
            {
              title: L(language, ['Indicadores Operativos y Expedientes', 'Operational & Dossier Indicators', '运营与档案指标', '營運與檔案指標']),
              headers: [L(language, ['Indicador', 'Indicator', '指标', '指標']), L(language, ['Cantidad', 'Count', '数量', '數量'])],
              rows: [
                [L(language, ['Préstamos Activos', 'Active Loans', '借出中', '借出中']), stats.loaned],
                [L(language, ['Garantías', 'Warranties', '保修中', '保固中']), stats.warranty],
                [L(language, ['Teletrabajo', 'Telework', '远程办公', '遠距辦公']), stats.telework],
                [L(language, ['Líderes', 'Leaders', '主管设备', '主管設備']), stats.leaders],
                [L(language, ['Perdidos', 'Lost', '遗失', '遺失']), stats.lost],
                [L(language, ['Falta Foto', 'Missing Photo', '缺照片', '缺照片']), stats.missingPhoto],
                [L(language, ['Falta Cédula', 'Missing ID', '缺证件', '缺證件']), stats.missingCedula],
              ],
            },
            {
              title: L(language, ['Por Departamento', 'By Department', '按部门', '按部門']),
              headers: [L(language, ['Departamento', 'Department', '部门', '部門']), L(language, ['Equipos', 'Assets', '设备数', '設備數'])],
              rows: stats.byDepartment.map((d) => [d.name, d.count]),
            },
            {
              title: L(language, ['Por Marca', 'By Brand', '按品牌', '按品牌']),
              headers: [L(language, ['Marca', 'Brand', '品牌', '品牌']), L(language, ['Equipos', 'Assets', '设备数', '設備數'])],
              rows: stats.byBrand.map((b) => [b.name, b.count]),
            },
            {
              title: L(language, ['Por Modelo', 'By Model', '按型号', '按型號']),
              headers: [L(language, ['Modelo', 'Model', '型号', '型號']), L(language, ['Equipos', 'Assets', '设备数', '設備數'])],
              rows: stats.byModel.slice(0, 40).map((m) => [m.name, m.count]),
            },
          ],
        },
        {
          name: L(language, ['Detalle', 'Detail', '明细', '明細']),
          headers: [
            L(language, ['Consecutivo', 'Consecutive', '编号', '編號']),
            L(language, ['Serial', 'Serial', '序列号', '序號']),
            L(language, ['Marca', 'Brand', '品牌', '品牌']),
            L(language, ['Modelo', 'Model', '型号', '型號']),
            L(language, ['Estado', 'Status', '状态', '狀態']),
            L(language, ['Asociado', 'Collaborator', '员工', '員工']),
            L(language, ['Departamento', 'Department', '部门', '部門']),
          ],
          rows: assets.map((a) => [
            a.consecutiveNumber,
            a.serial,
            a.brand,
            a.exactModel,
            statusLabel(a.primaryStatus, language),
            a.assignedUser?.fullName || '',
            a.assignedUser?.department || '',
          ]),
          statusColumns: [4],
        },
      ],
    },
    'Exportación Excel de estadísticas y reportes',
    assets.length
  );
}
