import * as XLSX from 'xlsx';
import {
  computeMissingPhotoAlert,
  type ColumnMapping,
  type EquivalenceRule,
  type InventoryHistoryEvent,
  type LaptopAsset,
} from '../types';
import { canManageInventory, getCurrentActorSignature } from './authService';
import { getNicaraguaTimestamp } from './clockService';
import { generateId } from './cryptoService';
import { dbGetAll, dbPutMany } from './db/indexedDbRepository';
import { getNextConsecutiveNumber } from './inventoryService';
import {
  isValidDepartmentLeader,
  normalizeSerial,
  normalizeText,
  parseBrandAndModel,
} from './validationService';

export interface ParsedSpreadsheet {
  headers: string[];
  rows: Record<string, string>[];
  fileName: string;
}

export interface ImportPreviewRow {
  rowIndex: number;
  serial: string;
  consecutiveNumber?: number;
  brand: string;
  exactModel: string;
  sourceStatus: string;
  mappedStatus: 'ASIGNADO' | 'DISPONIBLE' | 'MANTENIMIENTO_INTERIOR';
  assignedName: string;
  cedula: string;
  department: string;
  comment: string;
  purchaseDate: string;
  price: string;
  ipAddress: string;
  isLost: boolean;
  isWarranty: boolean;
  isLoaned: boolean;
  isLeader: boolean;
  validationState: 'VALIDO' | 'CONFLICTO_EXISTENTE' | 'DUPLICADO_ARCHIVO' | 'ERROR';
  errors: string[];
  existingAsset?: LaptopAsset;
  diffFields?: string[];
  action: 'IMPORTAR' | 'ACTUALIZAR' | 'OMITIR';
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const find = (patterns: string[]): string => {
    for (const h of headers) {
      const nh = normalizeText(h);
      if (patterns.some((p) => nh.includes(p))) return h;
    }
    return '';
  };

  return {
    serial: find(['numero de serie', 'serial', 'serie', '编号', 'service tag']),
    consecutive: find(['consecutivo', 'correlativo', 'no. interno']),
    brandModel: find(['numero de modelo de marca', '品牌型号', 'marca y modelo']),
    brand: find(['marca', 'brand']),
    model: find(['modelo exacto', 'modelo', 'model']),
    status: find(['condicion', 'estado', 'status', '状态']),
    assignedName: find(['adquiridor', '领用人', 'usuario', 'colaborador', 'asociado', 'nombre']),
    cedula: find(['cedula', 'identidad', 'dni']),
    department: find(['departamento', '领用部门', 'depto', 'area']),
    comment: find(['comentario', 'notas', 'observacion', '备注']),
    purchaseDate: find(['tiempo de compra', 'fecha de compra', '购买时间']),
    price: find(['precio', 'price', '价格']),
    ipAddress: find(['ip']),
  };
}

export function buildDefaultEquivalenceRules(uniqueStatusValues: string[]): EquivalenceRule[] {
  return uniqueStatusValues.map((raw) => {
    const n = normalizeText(raw);
    if (n.includes('en uso') || n.includes('使用中') || n === 'asignado') {
      return {
        sourceValue: raw,
        targetStatus: 'ASIGNADO',
        setLost: false,
        setWarranty: false,
        setLoaned: false,
        noteSuffix: '',
      };
    }
    if (n.includes('almacenamiento') || n.includes('仓库') || n === 'disponible' || n === 'stock') {
      return {
        sourceValue: raw,
        targetStatus: 'DISPONIBLE',
        setLost: false,
        setWarranty: false,
        setLoaned: false,
        noteSuffix: '',
      };
    }
    if (n.includes('mantenimiento') || n.includes('维修')) {
      return {
        sourceValue: raw,
        targetStatus: 'MANTENIMIENTO_INTERIOR',
        setLost: false,
        setWarranty: false,
        setLoaned: false,
        noteSuffix: '',
      };
    }
    if (n.includes('perdida') || n.includes('丢失') || n.includes('robado')) {
      return {
        sourceValue: raw,
        targetStatus: 'DISPONIBLE',
        setLost: true,
        setWarranty: false,
        setLoaned: false,
        noteSuffix: 'Importado como Perdida',
      };
    }
    if (n.includes('averiada') || n.includes('损坏')) {
      return {
        sourceValue: raw,
        targetStatus: 'MANTENIMIENTO_INTERIOR',
        setLost: false,
        setWarranty: false,
        setLoaned: false,
        noteSuffix: 'Averiada',
      };
    }
    return {
      sourceValue: raw,
      targetStatus: 'DISPONIBLE',
      setLost: false,
      setWarranty: false,
      setLoaned: false,
      noteSuffix: '',
    };
  });
}

function parseRFC4180CSV(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cur);
        cur = '';
      } else if (ch === '\n' || (ch === '\r' && clean[i + 1] === '\n')) {
        if (ch === '\r') i++;
        row.push(cur);
        rows.push(row);
        row = [];
        cur = '';
      } else if (ch === '\r') {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  if (cur || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export async function parseCsvText(csvText: string, fileName: string): Promise<ParsedSpreadsheet> {
  const matrix = parseRFC4180CSV(csvText);
  if (matrix.length === 0) {
    throw new Error('El archivo CSV está vacío.');
  }
  const headers = matrix[0].map((h, i) => h.trim() || `Columna_${i + 1}`);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const rec: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      rec[h] = (matrix[i][colIdx] ?? '').trim();
    });
    rows.push(rec);
  }
  return { headers, rows, fileName };
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSpreadsheet> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    return parseCsvText(text, file.name);
  }
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) throw new Error('El archivo Excel no contiene hojas.');
    const sheet = workbook.Sheets[firstSheetName];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: false,
    });
    if (json.length === 0) throw new Error('La hoja seleccionada no contiene registros.');
    const headers = Object.keys(json[0]);
    const rows = json.map((row) => {
      const out: Record<string, string> = {};
      for (const h of headers) {
        out[h] = String(row[h] ?? '').trim();
      }
      return out;
    });
    return { headers, rows, fileName: file.name };
  }
  throw new Error('Formato no soportado. Seleccione un archivo .csv o .xlsx.');
}

export async function loadAttachedRoujiCsv(): Promise<ParsedSpreadsheet> {
  const res = await fetch('/assets/aistudio/roujie_bd8c318a.csv');
  if (!res.ok) {
    throw new Error('No se pudo cargar el archivo base roujie_bd8c318a.csv adjunto.');
  }
  const text = await res.text();
  return parseCsvText(text, 'roujie_bd8c318a.csv');
}

export async function buildImportPreview(
  sheet: ParsedSpreadsheet,
  mapping: ColumnMapping,
  rules: EquivalenceRule[],
  detectWarrantyFromComments = true
): Promise<ImportPreviewRow[]> {
  const existingAssets = await dbGetAll<LaptopAsset>('assets');
  const existingBySerial = new Map<string, LaptopAsset>();
  for (const a of existingAssets) {
    existingBySerial.set(normalizeSerial(a.serial), a);
  }

  const ruleMap = new Map<string, EquivalenceRule>();
  for (const r of rules) {
    ruleMap.set(r.sourceValue.trim(), r);
  }

  const seenInFile = new Set<string>();
  const preview: ImportPreviewRow[] = [];

  sheet.rows.forEach((rawRow, idx) => {
    const rawSerial = mapping.serial ? rawRow[mapping.serial] || '' : '';
    const serial = normalizeSerial(rawSerial);

    const combinedBM = mapping.brandModel ? rawRow[mapping.brandModel] || '' : '';
    let brand = mapping.brand ? rawRow[mapping.brand] || '' : '';
    let exactModel = mapping.model ? rawRow[mapping.model] || '' : '';
    if (combinedBM && (!brand || !exactModel)) {
      const parsed = parseBrandAndModel(combinedBM);
      brand = brand || parsed.brand;
      exactModel = exactModel || parsed.exactModel;
    }
    if (!brand && exactModel) {
      brand = parseBrandAndModel(exactModel).brand;
    }

    const sourceStatus = mapping.status ? (rawRow[mapping.status] || '').trim() : '';
    const rule = ruleMap.get(sourceStatus);

    const assignedName = mapping.assignedName ? (rawRow[mapping.assignedName] || '').trim() : '';
    const cedula = mapping.cedula ? (rawRow[mapping.cedula] || '').trim() : '';
    const department = mapping.department ? (rawRow[mapping.department] || '').trim() : '';
    const rawComment = mapping.comment ? (rawRow[mapping.comment] || '').trim() : '';
    const comment = rule?.noteSuffix && !rawComment.includes(rule.noteSuffix)
      ? rawComment ? `${rawComment} | ${rule.noteSuffix}` : rule.noteSuffix
      : rawComment;
    const purchaseDate = mapping.purchaseDate ? (rawRow[mapping.purchaseDate] || '').trim() : '';
    const price = mapping.price ? (rawRow[mapping.price] || '').trim() : '';
    const ipAddress = mapping.ipAddress ? (rawRow[mapping.ipAddress] || '').trim() : '';
    const rawConsecutive = mapping.consecutive ? (rawRow[mapping.consecutive] || '').trim() : '';
    const consecutiveNumber = /^\d+$/.test(rawConsecutive) ? Number(rawConsecutive) : undefined;

    let mappedStatus = rule?.targetStatus || 'DISPONIBLE';
    // Rule consistency: if source says Perdida/lost AND has an assigned user, keep ASIGNADO + isLost=true
    if (rule?.setLost && assignedName) {
      mappedStatus = 'ASIGNADO';
    }
    // If mappedStatus is ASIGNADO but there's no assigned user name, fall back to DISPONIBLE
    if (mappedStatus === 'ASIGNADO' && !assignedName) {
      mappedStatus = 'DISPONIBLE';
    }

    const normComment = normalizeText(rawComment);
    const warrantyHint =
      detectWarrantyFromComments &&
      (normComment.includes('garantia') || normComment.includes('globalpro') || normComment.includes('global pro'));

    const errors: string[] = [];
    let validationState: ImportPreviewRow['validationState'] = 'VALIDO';
    let existingAsset: LaptopAsset | undefined;
    let diffFields: string[] = [];
    let action: ImportPreviewRow['action'] = 'IMPORTAR';

    if (!serial) {
      validationState = 'ERROR';
      errors.push('Número de serie vacío');
      action = 'OMITIR';
    } else if (seenInFile.has(serial)) {
      validationState = 'DUPLICADO_ARCHIVO';
      errors.push('Serial duplicado dentro del mismo archivo');
      action = 'OMITIR';
    } else {
      seenInFile.add(serial);
      if (mapping.status && sourceStatus && !rule) {
        errors.push(`Estado no reconocido: "${sourceStatus}"`);
      }
      const match = existingBySerial.get(serial);
      if (match) {
        existingAsset = match;
        validationState = 'CONFLICTO_EXISTENTE';
        if (match.primaryStatus !== mappedStatus) {
          diffFields.push(`Estado: ${match.primaryStatus} → ${mappedStatus}`);
        }
        if ((match.assignedUser?.fullName || '') !== assignedName) {
          diffFields.push(`Usuario: ${match.assignedUser?.fullName || '—'} → ${assignedName || '—'}`);
        }
        if ((match.exactModel || '') !== exactModel) {
          diffFields.push(`Modelo actualizado`);
        }
        if ((match.roujiComment || '') !== comment) {
          diffFields.push(`Comentario actualizado`);
        }
        action = 'OMITIR';
      }
    }

    preview.push({
      rowIndex: idx + 2,
      serial,
      consecutiveNumber,
      brand: brand || 'Sin marca',
      exactModel: exactModel || 'Sin modelo',
      sourceStatus,
      mappedStatus,
      assignedName,
      cedula,
      department,
      comment,
      purchaseDate,
      price,
      ipAddress,
      isLost: Boolean(rule?.setLost),
      isWarranty: Boolean(rule?.setWarranty) || warrantyHint,
      isLoaned: Boolean(rule?.setLoaned),
      isLeader: isValidDepartmentLeader(department),
      validationState,
      errors,
      existingAsset,
      diffFields,
      action,
    });
  });

  return preview;
}

export async function commitImport(
  rows: ImportPreviewRow[],
  fileName: string
): Promise<{ created: number; updated: number; skipped: number; errors: number }> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para confirmar importaciones.');
  }

  const allExisting = await dbGetAll<LaptopAsset>('assets');
  let nextConsecutive = getNextConsecutiveNumber(allExisting);
  const actor = getCurrentActorSignature();
  const now = getNicaraguaTimestamp();

  const assetsToPut: LaptopAsset[] = [];
  const eventsToPut: InventoryHistoryEvent[] = [];

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let errors = 0;

  for (const row of rows) {
    if (row.validationState === 'ERROR' || row.validationState === 'DUPLICADO_ARCHIVO') {
      errors++;
      continue;
    }

    if (row.action === 'OMITIR') {
      skipped++;
      continue;
    }

    if (row.action === 'ACTUALIZAR' && row.existingAsset) {
      const prev = row.existingAsset;
      const merged: LaptopAsset = {
        ...prev,
        brand: row.brand || prev.brand,
        exactModel: row.exactModel || prev.exactModel,
        primaryStatus: row.mappedStatus,
        assignedUser:
          row.mappedStatus === 'ASIGNADO' && row.assignedName
            ? {
                fullName: row.assignedName,
                cedula: row.cedula || prev.assignedUser?.cedula || '',
                department: row.department || prev.assignedUser?.department || '',
                photoUrl: prev.assignedUser?.photoUrl,
                photoFileId: prev.assignedUser?.photoFileId,
                assignedAt: prev.assignedUser?.assignedAt || now,
              }
            : null,
        isLost: row.isLost || prev.isLost,
        isWarranty: row.isWarranty || prev.isWarranty,
        isLoaned: row.isLoaned || prev.isLoaned,
        isLeader: row.isLeader || prev.isLeader,
        roujiComment: row.comment || prev.roujiComment,
        purchaseDate: row.purchaseDate || prev.purchaseDate,
        price: row.price || prev.price,
        ipAddress: row.ipAddress || prev.ipAddress,
        updatedAt: now,
      };
      merged.missingPhotoAlert = computeMissingPhotoAlert(merged);
      assetsToPut.push(merged);
      eventsToPut.push({
        id: generateId('evt'),
        assetId: merged.id,
        assetSerial: merged.serial,
        assetConsecutive: merged.consecutiveNumber,
        eventType: 'IMPORTACION',
        description: `Actualizado mediante importación (${fileName}).`,
        actorId: actor.id,
        actorUsername: actor.username,
        actorFullName: actor.fullName,
        actorRole: actor.role,
        timestamp: now,
        isSilentEdit: false,
      });
      updated++;
      continue;
    }

    // New record
    const consecutive = nextConsecutive++;
    const asset: LaptopAsset = {
      id: generateId('lap'),
      consecutiveNumber: consecutive,
      serial: row.serial,
      brand: row.brand,
      exactModel: row.exactModel,
      primaryStatus: row.mappedStatus,
      assignedUser:
        row.mappedStatus === 'ASIGNADO' && row.assignedName
          ? {
              fullName: row.assignedName,
              cedula: row.cedula || '',
              department: row.department || '',
              assignedAt: now,
            }
          : null,
      isLoaned: row.isLoaned,
      loanDetails: null,
      isWarranty: row.isWarranty,
      warrantyDetails: row.isWarranty
        ? { reason: 'Referencia detectada en importación Rouji', notes: row.comment }
        : null,
      isLeader: row.isLeader,
      isLost: row.isLost,
      telework: { isActive: false },
      missingPhotoAlert: false,
      roujiComment: row.comment,
      internalNotes: '',
      purchaseDate: row.purchaseDate,
      price: row.price,
      ipAddress: row.ipAddress,
      location:
        row.mappedStatus === 'ASIGNADO'
          ? row.department || 'Operaciones'
          : row.mappedStatus === 'MANTENIMIENTO_INTERIOR'
          ? 'Taller IT'
          : 'Bodega IT',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
      deletionReason: null,
    };
    asset.missingPhotoAlert = computeMissingPhotoAlert(asset);
    assetsToPut.push(asset);
    created++;
  }

  eventsToPut.push({
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'IMPORTACION',
    description: `Importación completada (${fileName}): ${created} nuevos, ${updated} actualizados, ${skipped} omitidos, ${errors} con error.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
    isSilentEdit: false,
    metadata: { fileName, created, updated, skipped, errors },
  });

  await dbPutMany('assets', assetsToPut);
  await dbPutMany('history', eventsToPut);

  return { created, updated, skipped, errors };
}

export function downloadImportErrorsCsv(rows: ImportPreviewRow[]): void {
  const errorRows = rows.filter((r) => r.errors.length > 0);
  const header = ['Fila', 'Serial', 'Marca', 'Modelo', 'Estado Archivo', 'Tipo', 'Detalle'];
  const lines = [
    header.join(','),
    ...errorRows.map((r) =>
      [
        r.rowIndex,
        `"${r.serial}"`,
        `"${r.brand}"`,
        `"${r.exactModel}"`,
        `"${r.sourceStatus}"`,
        `"${r.validationState}"`,
        `"${r.errors.join('; ')}"`,
      ].join(',')
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Errores_Importacion_CC_Global.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
