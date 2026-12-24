import {
  computeMissingCedulaAlert,
  computeMissingPhotoAlert,
  type AssignedBreakdown,
  type AvailableBreakdown,
  type DashboardStats,
  type HistoryEventType,
  type InventoryHistoryEvent,
  type LaptopAsset,
  type MaintenanceBreakdown,
  type MaintenanceExpedition,
  type MaintenanceStageFilterKey,
  type PrimaryStatus,
} from '../types';
import {
  canManageInventory,
  getCurrentActorSignature,
  isSuperAdmin,
} from './authService';
import { getNicaraguaTimestamp } from './clockService';
import { generateId } from './cryptoService';
import {
  dbDelete,
  dbGetAll,
  dbGetById,
  dbPut,
  dbRunTransaction,
} from './db/indexedDbRepository';
import { updateCollaboratorPhoto } from './collaboratorDossierService';
import {
  buildFullModelInfo,
  normalizeBrandDisplay,
  normalizeSerial,
} from './validationService';

export async function getAllAssets(): Promise<LaptopAsset[]> {
  return dbGetAll<LaptopAsset>('assets');
}

export async function getActiveAssets(): Promise<LaptopAsset[]> {
  const all = await getAllAssets();
  return all
    .filter((a) => !a.deletedAt)
    .sort((a, b) => a.consecutiveNumber - b.consecutiveNumber);
}

export async function getDeletedAssets(): Promise<LaptopAsset[]> {
  const all = await getAllAssets();
  return all
    .filter((a) => Boolean(a.deletedAt))
    .sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
}

export async function getAssetById(id: string): Promise<LaptopAsset | undefined> {
  return dbGetById<LaptopAsset>('assets', id);
}

export async function getHistoryEvents(assetId?: string): Promise<InventoryHistoryEvent[]> {
  const all = await dbGetAll<InventoryHistoryEvent>('history');
  const filtered = assetId ? all.filter((e) => e.assetId === assetId) : all;
  return filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function appendHistoryEvent(input: {
  assetId: string;
  assetSerial?: string;
  assetConsecutive?: number;
  eventType: HistoryEventType;
  description: string;
  isSilentEdit?: boolean;
  operationId?: string;
  metadata?: Record<string, unknown>;
}): Promise<InventoryHistoryEvent> {
  const actor = getCurrentActorSignature();
  const event: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: input.assetId,
    assetSerial: input.assetSerial,
    assetConsecutive: input.assetConsecutive,
    eventType: input.eventType,
    description: input.description,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: Boolean(input.isSilentEdit),
    operationId: input.operationId,
    metadata: input.metadata,
  };
  await dbPut('history', event);
  return event;
}

export function getNextConsecutiveNumber(existingAssets: LaptopAsset[]): number {
  if (existingAssets.length === 0) return 1;
  let max = 0;
  for (const a of existingAssets) {
    if (a.consecutiveNumber > max) max = a.consecutiveNumber;
  }
  return max + 1;
}

export async function createAsset(input: {
  serial: string;
  brand: string;
  exactModel: string;
  technicalDescription?: string;
  primaryStatus?: PrimaryStatus;
  roujiComment?: string;
  internalNotes?: string;
  purchaseDate?: string;
  price?: string;
  ipAddress?: string;
  location?: string;
}): Promise<LaptopAsset> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para registrar equipos en el inventario.');
  }

  const serial = normalizeSerial(input.serial);
  if (!serial) {
    throw new Error('El número de serie es obligatorio.');
  }
  if (!input.brand.trim() || !input.exactModel.trim()) {
    throw new Error('La marca y el modelo exacto son obligatorios.');
  }

  const all = await getAllAssets();
  const duplicate = all.find((a) => normalizeSerial(a.serial) === serial);
  if (duplicate) {
    const location = duplicate.deletedAt ? 'en Papelera' : `(#${duplicate.consecutiveNumber})`;
    throw new Error(`El número de serie "${serial}" ya existe en el inventario ${location}.`);
  }

  const nextConsecutive = getNextConsecutiveNumber(all);
  const now = getNicaraguaTimestamp();
  const initialStatus: PrimaryStatus =
    input.primaryStatus === 'MANTENIMIENTO_INTERIOR' ? 'MANTENIMIENTO_INTERIOR' : 'DISPONIBLE';

  const asset: LaptopAsset = {
    id: generateId('lap'),
    consecutiveNumber: nextConsecutive,
    serial,
    brand: input.brand.trim(),
    exactModel: input.exactModel.trim(),
    technicalDescription: (input.technicalDescription || '').trim(),
    primaryStatus: initialStatus,
    assignedUser: null,
    isLoaned: false,
    loanDetails: null,
    isWarranty: false,
    warrantyDetails: null,
    isLeader: false,
    isLost: false,
    telework: { isActive: false },
    missingPhotoAlert: false,
    roujiComment: (input.roujiComment || '').trim(),
    internalNotes: (input.internalNotes || '').trim(),
    purchaseDate: input.purchaseDate?.trim() || '',
    price: input.price?.trim() || '',
    ipAddress: input.ipAddress?.trim() || '',
    location: input.location?.trim() || 'Bodega IT',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    deletedBy: null,
    deletionReason: null,
  };

  await dbPut('assets', asset);

  await appendHistoryEvent({
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'ALTA',
    description: `Alta de equipo #${asset.consecutiveNumber} (${asset.serial}) — ${asset.brand} ${asset.exactModel}. Estado inicial: ${asset.primaryStatus}.`,
    metadata: {
      brand: asset.brand,
      exactModel: asset.exactModel,
      initialStatus: asset.primaryStatus,
    },
  });

  return asset;
}

export async function updateAssetDescriptive(
  assetId: string,
  updates: {
    brand: string;
    exactModel: string;
    technicalDescription?: string;
    roujiComment: string;
    internalNotes: string;
    purchaseDate?: string;
    price?: string;
    ipAddress?: string;
    location?: string;
    isSilentEdit: boolean;
    editReason?: string;
  }
): Promise<LaptopAsset> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para editar fichas técnicas.');
  }

  const asset = await getAssetById(assetId);
  if (!asset) throw new Error('Equipo no encontrado.');
  if (asset.deletedAt) throw new Error('No se puede editar un equipo en Papelera. Restáurelo primero.');

  const now = getNicaraguaTimestamp();
  const updated: LaptopAsset = {
    ...asset,
    brand: updates.brand.trim() || asset.brand,
    exactModel: updates.exactModel.trim() || asset.exactModel,
    technicalDescription: updates.technicalDescription !== undefined
      ? updates.technicalDescription.trim()
      : (asset.technicalDescription || ''),
    roujiComment: updates.roujiComment.trim(),
    internalNotes: updates.internalNotes.trim(),
    purchaseDate: updates.purchaseDate?.trim() ?? asset.purchaseDate,
    price: updates.price?.trim() ?? asset.price,
    ipAddress: updates.ipAddress?.trim() ?? asset.ipAddress,
    location: updates.location?.trim() ?? asset.location,
    updatedAt: now,
  };

  updated.missingPhotoAlert = computeMissingPhotoAlert(updated);

  await dbPut('assets', updated);

  const changes: string[] = [];
  if (asset.brand !== updated.brand) changes.push(`Marca: ${asset.brand} → ${updated.brand}`);
  if (asset.exactModel !== updated.exactModel) changes.push(`Modelo actualizado`);
  if ((asset.technicalDescription || '') !== (updated.technicalDescription || '')) changes.push('Descripción técnica modificada');
  if (asset.roujiComment !== updated.roujiComment) changes.push('Comentario Rouji modificado');
  if (asset.internalNotes !== updated.internalNotes) changes.push('Notas internas modificadas');
  if (asset.location !== updated.location) changes.push(`Ubicación: ${asset.location || '—'} → ${updated.location || '—'}`);
  if (asset.ipAddress !== updated.ipAddress) changes.push(`IP: ${asset.ipAddress || '—'} → ${updated.ipAddress || '—'}`);

  await appendHistoryEvent({
    assetId: updated.id,
    assetSerial: updated.serial,
    assetConsecutive: updated.consecutiveNumber,
    eventType: updates.isSilentEdit ? 'EDICION_SILENCIOSA' : 'ALTA',
    description: updates.isSilentEdit
      ? `Edición silenciosa de datos descriptivos: ${changes.join(', ') || 'sin cambios sustanciales'}.${updates.editReason ? ` Motivo: ${updates.editReason}` : ''}`
      : `Actualización técnica registrada: ${changes.join(', ') || 'sin cambios'}.${updates.editReason ? ` Motivo: ${updates.editReason}` : ''}`,
    isSilentEdit: updates.isSilentEdit,
    metadata: {
      changes,
      reason: updates.editReason || '',
      ...(asset.roujiComment !== updated.roujiComment
        ? {
            previousRoujiComment: asset.roujiComment,
            newRoujiComment: updated.roujiComment,
          }
        : {}),
      ...(asset.internalNotes !== updated.internalNotes
        ? {
            previousInternalNotes: asset.internalNotes,
            newInternalNotes: updated.internalNotes,
          }
        : {}),
    },
  });

  return updated;
}

/**
 * Updates only operational comments/observations (`internalNotes`) without
 * altering `technicalDescription` (specs/CPU/origin). Always records a traceable
 * `COMENTARIO` history entry containing the previous and new text.
 */
export async function updateAssetComments(
  assetId: string,
  internalNotes: string,
  reason?: string
): Promise<LaptopAsset> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para editar comentarios de equipos.');
  }

  const asset = await getAssetById(assetId);
  if (!asset) throw new Error('Equipo no encontrado.');
  if (asset.deletedAt) {
    throw new Error('No se puede comentar un equipo en Papelera. Restáurelo primero.');
  }

  const previousComment = asset.internalNotes || '';
  const newComment = internalNotes.trim();
  if (previousComment === newComment) {
    return asset;
  }

  const now = getNicaraguaTimestamp();
  const updated: LaptopAsset = {
    ...asset,
    internalNotes: newComment,
    updatedAt: now,
  };

  await dbPut('assets', updated);

  const actionDesc = !newComment
    ? `Comentario operativo eliminado en equipo #${updated.consecutiveNumber} (${updated.serial}).`
    : !previousComment
    ? `Comentario operativo agregado en equipo #${updated.consecutiveNumber} (${updated.serial}).`
    : `Comentario operativo actualizado en equipo #${updated.consecutiveNumber} (${updated.serial}).`;

  await appendHistoryEvent({
    assetId: updated.id,
    assetSerial: updated.serial,
    assetConsecutive: updated.consecutiveNumber,
    eventType: 'COMENTARIO',
    description: `${actionDesc}${reason?.trim() ? ` Motivo: ${reason.trim()}.` : ''} Anterior: "${previousComment || '—'}" → Nuevo: "${newComment || '—'}".`,
    metadata: {
      previousComment,
      newComment,
      reason: reason?.trim() || '',
    },
  });

  return updated;
}

export async function uploadAssetCollaboratorPhoto(
  assetId: string,
  file: File,
  confirmedReplace = true
): Promise<LaptopAsset> {
  void confirmedReplace;
  await updateCollaboratorPhoto({ assetId, file });
  const updated = await getAssetById(assetId);
  if (!updated) throw new Error('Equipo no encontrado.');
  return updated;
}

export async function sendAssetToTrash(assetId: string, reason: string): Promise<LaptopAsset> {
  if (!isSuperAdmin()) {
    throw new Error('Solo el Super Admin puede enviar equipos a la Papelera.');
  }
  if (!reason.trim()) {
    throw new Error('Debe indicar el motivo para enviar el equipo a la Papelera.');
  }

  const asset = await getAssetById(assetId);
  if (!asset) throw new Error('Equipo no encontrado.');
  if (asset.deletedAt) throw new Error('El equipo ya se encuentra en la Papelera.');
  if (asset.isLoaned) {
    throw new Error('El equipo tiene un préstamo activo. Registre la devolución antes de enviarlo a Papelera.');
  }

  const actor = getCurrentActorSignature();
  const updated: LaptopAsset = {
    ...asset,
    deletedAt: actor.timestamp,
    deletedBy: `${actor.fullName} (${actor.username})`,
    deletionReason: reason.trim(),
    updatedAt: actor.timestamp,
  };

  await dbPut('assets', updated);

  await appendHistoryEvent({
    assetId: updated.id,
    assetSerial: updated.serial,
    assetConsecutive: updated.consecutiveNumber,
    eventType: 'PAPELERA',
    description: `Equipo #${updated.consecutiveNumber} (${updated.serial}) enviado a Papelera. Motivo: ${reason.trim()}.`,
    metadata: { reason: reason.trim() },
  });

  return updated;
}

export async function restoreAssetFromTrash(assetId: string): Promise<LaptopAsset> {
  if (!isSuperAdmin() && !canManageInventory()) {
    throw new Error('No tiene permisos para restaurar equipos.');
  }

  const asset = await getAssetById(assetId);
  if (!asset) throw new Error('Equipo no encontrado.');
  if (!asset.deletedAt) throw new Error('El equipo no está en la Papelera.');

  const all = await getAllAssets();
  const serialConflict = all.find(
    (a) => a.id !== asset.id && !a.deletedAt && normalizeSerial(a.serial) === normalizeSerial(asset.serial)
  );
  if (serialConflict) {
    throw new Error(`Conflicto de integridad: ya existe otro equipo activo con el serial ${asset.serial}.`);
  }

  const consecutiveConflict = all.find(
    (a) => a.id !== asset.id && !a.deletedAt && a.consecutiveNumber === asset.consecutiveNumber
  );
  if (consecutiveConflict) {
    throw new Error(`Conflicto de integridad: ya existe otro equipo activo con el consecutivo #${asset.consecutiveNumber}.`);
  }

  const updated: LaptopAsset = {
    ...asset,
    deletedAt: null,
    deletedBy: null,
    deletionReason: null,
    updatedAt: getNicaraguaTimestamp(),
  };

  await dbPut('assets', updated);

  await appendHistoryEvent({
    assetId: updated.id,
    assetSerial: updated.serial,
    assetConsecutive: updated.consecutiveNumber,
    eventType: 'RESTAURACION',
    description: `Equipo #${updated.consecutiveNumber} (${updated.serial}) restaurado desde Papelera.`,
  });

  return updated;
}

export async function permanentDeleteAsset(assetId: string, reason: string): Promise<void> {
  if (!isSuperAdmin()) {
    throw new Error('Solo el Super Admin puede eliminar definitivamente un registro.');
  }
  if (!reason.trim()) {
    throw new Error('Debe indicar el motivo de la eliminación definitiva.');
  }

  const asset = await getAssetById(assetId);
  if (!asset) throw new Error('Equipo no encontrado.');
  if (!asset.deletedAt) {
    throw new Error('Envíe primero el equipo a la Papelera antes de eliminarlo definitivamente.');
  }

  if (asset.isLoaned || asset.primaryStatus === 'ASIGNADO') {
    throw new Error('El equipo aún presenta una asignación o préstamo activo. Resuelva las dependencias primero.');
  }

  const actor = getCurrentActorSignature();
  await dbRunTransaction(['assets', 'history'], (stores) => {
    stores.assets.delete(asset.id);
    const evt: InventoryHistoryEvent = {
      id: generateId('evt'),
      assetId: asset.id,
      assetSerial: asset.serial,
      assetConsecutive: asset.consecutiveNumber,
      eventType: 'ELIMINACION_DEFINITIVA',
      description: `Eliminación definitiva del equipo #${asset.consecutiveNumber} (${asset.serial}). Motivo: ${reason.trim()}. El historial técnico se conserva por auditoría.`,
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: actor.timestamp,
      isSilentEdit: false,
      metadata: { reason: reason.trim(), serial: asset.serial, consecutive: asset.consecutiveNumber },
    };
    stores.history.put(evt);
  });
}

export async function forceDeleteAssetCheck(assetId: string): Promise<void> {
  if (!isSuperAdmin()) {
    throw new Error('Solo el Super Admin puede eliminar registros de forma directa.');
  }
  await dbDelete('assets', assetId);
}

export function getLatestMaintenanceExpeditionMap(
  expeditions: MaintenanceExpedition[]
): Map<string, MaintenanceExpedition> {
  const map = new Map<string, MaintenanceExpedition>();
  // Sort newest first so the first entry per assetId is the most recent expedition.
  // Open expeditions take precedence over closed ones when both exist.
  const sorted = [...expeditions].sort((a, b) => {
    const aOpen = a.status !== 'CERRADO' ? 0 : 1;
    const bOpen = b.status !== 'CERRADO' ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return (b.updatedAt || b.intakeDate).localeCompare(a.updatedAt || a.intakeDate);
  });
  for (const exp of sorted) {
    if (!map.has(exp.assetId)) {
      map.set(exp.assetId, exp);
    }
  }
  return map;
}

export function getAssetMaintenanceStage(
  asset: LaptopAsset,
  expeditionMap: Map<string, MaintenanceExpedition>
): Exclude<MaintenanceStageFilterKey, 'TODAS'> {
  const exp = expeditionMap.get(asset.id);
  if (!exp) return 'SIN_EXPEDIENTE';
  if (exp.status === 'CERRADO') {
    if (exp.closure?.outcome === 'REPARADO') return 'REPARADO_PENDIENTE';
    if (exp.closure?.outcome === 'NO_REPARABLE') return 'NO_REPARABLE';
    return 'SIN_EXPEDIENTE';
  }
  switch (exp.status) {
    case 'EN_DIAGNOSTICO':
      return 'EN_DIAGNOSTICO';
    case 'EN_REPARACION':
      return 'EN_REPARACION';
    case 'PENDIENTE_REPUESTO':
      return 'PENDIENTE_REPUESTO';
    case 'EN_PRUEBAS':
      return 'EN_PRUEBAS';
    case 'REPARADO':
      return 'REPARADO_PENDIENTE';
    case 'NO_REPARABLE':
      return 'NO_REPARABLE';
    case 'RECIBIDO':
    default:
      return 'RECIBIDO';
  }
}

export function computeDashboardStats(
  activeAssets: LaptopAsset[],
  maintenanceExpeditions: MaintenanceExpedition[] = []
): DashboardStats {
  const brandMap = new Map<string, number>();
  const modelMap = new Map<
    string,
    { name: string; brand: string; modelPart: string; isUnspecified: boolean; count: number }
  >();
  const deptMap = new Map<string, number>();
  const collabMap = new Map<string, number>();
  const expeditionMap = getLatestMaintenanceExpeditionMap(maintenanceExpeditions);

  let assigned = 0;
  let available = 0;
  let maintenance = 0;
  let loaned = 0;
  let warranty = 0;
  let lost = 0;
  let telework = 0;
  let leaders = 0;
  let missingPhoto = 0;
  let missingCedula = 0;

  const assignedBreakdown: AssignedBreakdown = {
    total: 0,
    telework: 0,
    leaders: 0,
    missingPhoto: 0,
    missingCedula: 0,
    warranty: 0,
    loaned: 0,
    lost: 0,
  };

  const availableBreakdown: AvailableBreakdown = {
    total: 0,
    warranty: 0,
    loaned: 0,
    lost: 0,
    leaders: 0,
    telework: 0,
  };

  const maintenanceBreakdown: MaintenanceBreakdown = {
    total: 0,
    noExpedition: 0,
    received: 0,
    diagnosis: 0,
    inRepair: 0,
    waitingParts: 0,
    inTests: 0,
    repairedPending: 0,
    nonRepairable: 0,
    warranty: 0,
    lost: 0,
  };

  for (const a of activeAssets) {
    const isMissingPhoto = computeMissingPhotoAlert(a);
    const isMissingCedula = computeMissingCedulaAlert(a);
    const isTelework = Boolean(a.telework?.isActive);

    if (a.isLoaned) loaned++;
    if (a.isWarranty) warranty++;
    if (a.isLost) lost++;
    if (isTelework) telework++;
    if (a.isLeader) leaders++;
    if (isMissingPhoto) missingPhoto++;
    if (isMissingCedula) missingCedula++;

    if (a.primaryStatus === 'ASIGNADO') {
      assigned++;
      assignedBreakdown.total++;
      if (isTelework) assignedBreakdown.telework++;
      if (a.isLeader) assignedBreakdown.leaders++;
      if (isMissingPhoto) assignedBreakdown.missingPhoto++;
      if (isMissingCedula) assignedBreakdown.missingCedula++;
      if (a.isWarranty) assignedBreakdown.warranty++;
      if (a.isLoaned) assignedBreakdown.loaned++;
      if (a.isLost) assignedBreakdown.lost++;
    } else if (a.primaryStatus === 'DISPONIBLE') {
      available++;
      availableBreakdown.total++;
      if (a.isWarranty) availableBreakdown.warranty++;
      if (a.isLoaned) availableBreakdown.loaned++;
      if (a.isLost) availableBreakdown.lost++;
      if (a.isLeader) availableBreakdown.leaders++;
      if (isTelework) availableBreakdown.telework++;
    } else if (a.primaryStatus === 'MANTENIMIENTO_INTERIOR') {
      maintenance++;
      maintenanceBreakdown.total++;
      if (a.isWarranty) maintenanceBreakdown.warranty++;
      if (a.isLost) maintenanceBreakdown.lost++;

      const stage = getAssetMaintenanceStage(a, expeditionMap);
      switch (stage) {
        case 'EN_DIAGNOSTICO':
          maintenanceBreakdown.diagnosis++;
          break;
        case 'EN_REPARACION':
          maintenanceBreakdown.inRepair++;
          break;
        case 'PENDIENTE_REPUESTO':
          maintenanceBreakdown.waitingParts++;
          break;
        case 'EN_PRUEBAS':
          maintenanceBreakdown.inTests++;
          break;
        case 'REPARADO_PENDIENTE':
          maintenanceBreakdown.repairedPending++;
          break;
        case 'NO_REPARABLE':
          maintenanceBreakdown.nonRepairable++;
          break;
        case 'RECIBIDO':
          maintenanceBreakdown.received++;
          break;
        case 'SIN_EXPEDIENTE':
        default:
          maintenanceBreakdown.noExpedition++;
          break;
      }
    }

    const brand = normalizeBrandDisplay(a.brand, a.exactModel);
    brandMap.set(brand, (brandMap.get(brand) || 0) + 1);

    const modelInfo = buildFullModelInfo(a.brand, a.exactModel);
    const modelKey = `${modelInfo.brand.toLowerCase()}::${modelInfo.isUnspecified ? '__unspecified__' : modelInfo.modelPart.toLowerCase()}`;
    const prevModel = modelMap.get(modelKey);
    if (prevModel) prevModel.count++;
    else {
      modelMap.set(modelKey, {
        name: modelInfo.fullModel,
        brand: modelInfo.brand,
        modelPart: modelInfo.modelPart,
        isUnspecified: modelInfo.isUnspecified,
        count: 1,
      });
    }

    if (a.primaryStatus === 'ASIGNADO' && a.assignedUser) {
      const dept = a.assignedUser.department || 'Sin departamento';
      deptMap.set(dept, (deptMap.get(dept) || 0) + 1);

      const name = a.assignedUser.fullName || 'Sin nombre';
      collabMap.set(name, (collabMap.get(name) || 0) + 1);
    }
  }

  return {
    total: activeAssets.length,
    assigned,
    available,
    maintenance,
    loaned,
    warranty,
    lost,
    telework,
    leaders,
    missingPhoto,
    missingCedula,
    assignedBreakdown,
    availableBreakdown,
    maintenanceBreakdown,
    byBrand: Array.from(brandMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    byModel: Array.from(modelMap.values()).sort((a, b) => b.count - a.count),
    byDepartment: Array.from(deptMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    byCollaborator: Array.from(collabMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
  };
}
