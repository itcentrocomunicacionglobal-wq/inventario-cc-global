import type { InventoryHistoryEvent, LaptopAsset } from '../types';
import type {
  DocumentType,
  GeneratedDocumentRecord,
  LabelPrintLog,
  LeaderHistoryRecord,
} from '../types/extended';
import { getCurrentActorSignature, hasRole } from './authService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbRunTransaction } from './db/indexedDbRepository';

export async function listLeaderHistory(): Promise<LeaderHistoryRecord[]> {
  const all = await dbGetAll<LeaderHistoryRecord>('leaderHistory');
  return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function setAssetLeaderStatus(input: {
  assetId: string;
  isLeader: boolean;
  reason: string;
  startDate?: string;
  endDate?: string;
}): Promise<LaptopAsset> {
  if (!hasRole(['SUPER_ADMIN', 'RRHH'])) {
    throw new Error('Solo RRHH o Super Admin pueden modificar la condición de líder.');
  }
  if (!input.reason.trim()) {
    throw new Error('Indique el motivo del cambio de condición de líder.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');

  const actor = getCurrentActorSignature();
  const updated: LaptopAsset = {
    ...asset,
    isLeader: input.isLeader,
    updatedAt: actor.timestamp,
  };

  const leaderRec: LeaderHistoryRecord = {
    id: generateId('ldr'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    employeeName: asset.assignedUser?.fullName || 'Sin asignar',
    employeeCedula: asset.assignedUser?.cedula || '',
    department: asset.assignedUser?.department || '',
    action: input.isLeader ? 'ACTIVADO' : 'DESACTIVADO',
    startDate: input.startDate,
    endDate: input.endDate,
    reason: input.reason.trim(),
    actor,
    timestamp: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'LIDER',
    description: `Condición de Líder ${input.isLeader ? 'ACTIVADA' : 'DESACTIVADA'} para ${leaderRec.employeeName}. Motivo: ${input.reason.trim()}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { isLeader: input.isLeader, reason: input.reason.trim() },
  };

  await dbRunTransaction(['assets', 'leaderHistory', 'history'], (stores) => {
    stores.assets.put(updated);
    stores.leaderHistory.put(leaderRec);
    stores.history.put(evt);
  });

  return updated;
}

export async function listGeneratedDocuments(): Promise<GeneratedDocumentRecord[]> {
  const all = await dbGetAll<GeneratedDocumentRecord>('documents');
  return all.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}

export async function logGeneratedDocument(input: {
  type: DocumentType;
  assetId: string;
  assetSerial?: string;
  assetConsecutive?: number;
  collaboratorName?: string;
  collaboratorCedula?: string;
  notes?: string;
}): Promise<GeneratedDocumentRecord> {
  const actor = getCurrentActorSignature();
  const existing = await listGeneratedDocuments();
  const prefix =
    input.type === 'ACTA_ENTREGA'
      ? 'AE'
      : input.type === 'ACTA_DEVOLUCION'
      ? 'AD'
      : input.type === 'HOJA_CONTROL_FIRMAS'
      ? 'HCF'
      : 'AA';

  const record: GeneratedDocumentRecord = {
    id: generateId('docrec'),
    documentCode: `${prefix}-${String(existing.length + 1).padStart(4, '0')}`,
    type: input.type,
    assetId: input.assetId,
    assetSerial: input.assetSerial,
    assetConsecutive: input.assetConsecutive,
    collaboratorName: input.collaboratorName,
    collaboratorCedula: input.collaboratorCedula,
    generatedAt: actor.timestamp,
    generatedBy: actor,
    notes: input.notes,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: input.assetId || '__SYSTEM__',
    assetSerial: input.assetSerial,
    assetConsecutive: input.assetConsecutive,
    eventType: 'EXPORTACION',
    description: `Documento generado: ${record.documentCode} (${input.type})${input.collaboratorName ? ` — ${input.collaboratorName}` : ''}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { documentCode: record.documentCode, type: input.type },
  };

  await dbRunTransaction(['documents', 'history'], (stores) => {
    stores.documents.put(record);
    stores.history.put(evt);
  });

  return record;
}

export async function listLabelPrintLogs(): Promise<LabelPrintLog[]> {
  const all = await dbGetAll<LabelPrintLog>('labelLogs');
  return all.sort((a, b) => b.printedAt.localeCompare(a.printedAt));
}

export async function logLabelPrintBatch(
  items: { assetId: string; assetSerial: string; assetConsecutive: number; quantity: number }[]
): Promise<void> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('Solo IT o Super Admin pueden registrar impresión de etiquetas.');
  }
  const actor = getCurrentActorSignature();
  const existingLogs = await listLabelPrintLogs();

  const newLogs: LabelPrintLog[] = [];
  const newEvents: InventoryHistoryEvent[] = [];

  for (const item of items) {
    const previouslyPrinted = existingLogs.some((l) => l.assetId === item.assetId);
    const reason = previouslyPrinted ? 'REIMPRESION' : 'PRIMERA_IMPRESION';
    newLogs.push({
      id: generateId('lbl'),
      assetId: item.assetId,
      assetSerial: item.assetSerial,
      assetConsecutive: item.assetConsecutive,
      quantity: item.quantity,
      reason,
      printedBy: actor,
      printedAt: actor.timestamp,
    });
    newEvents.push({
      id: generateId('evt'),
      assetId: item.assetId,
      assetSerial: item.assetSerial,
      assetConsecutive: item.assetConsecutive,
      eventType: 'EXPORTACION',
      description: `Etiqueta NIIMBOT 50×30 mm enviada al diálogo de impresión (${reason}, x${item.quantity}).`,
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: actor.timestamp,
      isSilentEdit: false,
      metadata: { labelReason: reason, quantity: item.quantity },
    });
  }

  await dbRunTransaction(['labelLogs', 'history'], (stores) => {
    for (const l of newLogs) stores.labelLogs.put(l);
    for (const e of newEvents) stores.history.put(e);
  });
}
