import {
  computeMissingCedulaAlert,
  computeMissingPhotoAlert,
  type CollaboratorRecord,
  type InventoryHistoryEvent,
  type LaptopAsset,
} from '../types';
import { canManageInventory, getCurrentActorSignature, hasRole } from './authService';
import { getNicaraguaTimestamp } from './clockService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbPut, dbRunTransaction } from './db/indexedDbRepository';
import { syncCollaboratorMissingDataTasks } from './collaboratorDossierService';
import { isValidCedula, normalizeCedula, normalizeText } from './validationService';

export async function listCollaborators(): Promise<CollaboratorRecord[]> {
  const list = await dbGetAll<CollaboratorRecord>('collaborators');
  return list.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export async function upsertCollaboratorFromAssignment(input: {
  fullName: string;
  cedula: string;
  department: string;
  position?: string;
}): Promise<CollaboratorRecord> {
  const cedula = normalizeCedula(input.cedula);
  const all = await listCollaborators();
  const existing = all.find(
    (c) =>
      (cedula && normalizeCedula(c.cedula) === cedula) ||
      normalizeText(c.fullName) === normalizeText(input.fullName)
  );
  const now = getNicaraguaTimestamp();
  if (existing) {
    const updated: CollaboratorRecord = {
      ...existing,
      fullName: input.fullName.trim(),
      cedula: cedula || existing.cedula,
      department: input.department.trim() || existing.department,
      position: input.position?.trim() || existing.position,
      employmentStatus: 'ACTIVO',
      updatedAt: now,
    };
    await dbPut('collaborators', updated);
    return updated;
  }

  const created: CollaboratorRecord = {
    id: generateId('col'),
    fullName: input.fullName.trim(),
    cedula,
    department: input.department.trim(),
    position: input.position?.trim() || 'Operador',
    employmentStatus: 'ACTIVO',
    createdAt: now,
    updatedAt: now,
  };
  await dbPut('collaborators', created);
  return created;
}

export async function assignLaptop(input: {
  assetId: string;
  fullName: string;
  cedula: string;
  department: string;
  position?: string;
  assignmentType?: string;
  reason?: string;
}): Promise<LaptopAsset> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para asignar equipos.');
  }

  const fullName = input.fullName.trim();
  const department = input.department.trim();
  const cedula = normalizeCedula(input.cedula);

  if (!fullName) throw new Error('El nombre del colaborador es obligatorio.');
  if (!department) throw new Error('El departamento es obligatorio.');
  if (!isValidCedula(cedula)) {
    throw new Error('La cédula debe tener el formato exacto 000-000000-0000A.');
  }

  // Re-validate directly against persisted storage before mutating
  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado o está en Papelera.');
  if (asset.primaryStatus !== 'DISPONIBLE') {
    throw new Error(`El equipo ${asset.serial} no está disponible (estado actual: ${asset.primaryStatus}).`);
  }
  if (asset.isLoaned) {
    throw new Error(`El equipo ${asset.serial} tiene un préstamo activo y no puede asignarse.`);
  }
  if (asset.isLost) {
    throw new Error(`El equipo ${asset.serial} está reportado como perdido.`);
  }

  const actor = getCurrentActorSignature();
  const collabRecord = await upsertCollaboratorFromAssignment({
    fullName,
    cedula,
    department,
    position: input.position,
  });

  const updated: LaptopAsset = {
    ...asset,
    primaryStatus: 'ASIGNADO',
    assignedUser: {
      collaboratorId: collabRecord.id,
      fullName,
      cedula,
      department,
      position: input.position?.trim() || 'Operador',
      photoUrl: collabRecord.photoUrl,
      photoFileId: collabRecord.photoFileId,
      assignedAt: actor.timestamp,
    },
    missingPhotoAlert: !collabRecord.photoUrl,
    updatedAt: actor.timestamp,
  };
  updated.missingPhotoAlert = computeMissingPhotoAlert(updated);
  updated.missingCedulaAlert = computeMissingCedulaAlert(updated);

  const event: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: updated.id,
    assetSerial: updated.serial,
    assetConsecutive: updated.consecutiveNumber,
    eventType: 'ASIGNACION',
    description: `Asignado a ${fullName} (${cedula}) — ${department}.${input.assignmentType ? ` Tipo: ${input.assignmentType}.` : ''}${input.reason ? ` Obs: ${input.reason}` : ''}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      fullName,
      cedula,
      department,
      position: input.position || 'Operador',
      assignmentType: input.assignmentType || 'Nueva asignación',
      reason: input.reason || '',
    },
  };

  await dbRunTransaction(['assets', 'history'], (stores) => {
    stores.assets.put(updated);
    stores.history.put(event);
  });

  await syncCollaboratorMissingDataTasks();

  return updated;
}

export async function releaseLaptop(input: {
  assetId: string;
  reason: string;
  physicalCondition: string;
  observations?: string;
  receivedConfirmed: boolean;
}): Promise<LaptopAsset> {
  if (!hasRole(['SUPER_ADMIN', 'IT', 'RRHH'])) {
    throw new Error('No tiene permisos para liberar equipos.');
  }
  if (!input.receivedConfirmed) {
    throw new Error('Debe confirmar la recepción física del equipo.');
  }
  if (!input.reason.trim()) {
    throw new Error('Seleccione el motivo de liberación.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');
  if (asset.primaryStatus !== 'ASIGNADO' || !asset.assignedUser) {
    throw new Error('El equipo no tiene una asignación activa para liberar.');
  }

  const prevUser = asset.assignedUser;
  const actor = getCurrentActorSignature();

  const updated: LaptopAsset = {
    ...asset,
    primaryStatus: 'DISPONIBLE',
    assignedUser: null,
    isLeader: false,
    telework: { isActive: false },
    missingPhotoAlert: false,
    missingCedulaAlert: false,
    updatedAt: actor.timestamp,
  };

  const event: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: updated.id,
    assetSerial: updated.serial,
    assetConsecutive: updated.consecutiveNumber,
    eventType: 'LIBERACION',
    description: `Liberado de ${prevUser.fullName} (${prevUser.cedula || 'sin cédula'}). Motivo: ${input.reason}. Estado físico: ${input.physicalCondition}.${input.observations ? ` Obs: ${input.observations}` : ''}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      previousUser: prevUser.fullName,
      previousCedula: prevUser.cedula,
      previousDepartment: prevUser.department,
      reason: input.reason,
      physicalCondition: input.physicalCondition,
      observations: input.observations || '',
      wasLeader: asset.isLeader,
      wasTelework: asset.telework.isActive,
    },
  };

  await dbRunTransaction(['assets', 'history'], (stores) => {
    stores.assets.put(updated);
    stores.history.put(event);
  });

  return updated;
}

/**
 * Logical atomic equipment swap: releases old laptop & assigns new laptop to the exact same collaborator.
 */
export async function quickEquipmentChange(input: {
  oldAssetId: string;
  newAssetId: string;
  reason: string;
  oldPhysicalCondition: string;
  oldGoesToMaintenance?: boolean;
  observations?: string;
}): Promise<{ oldAsset: LaptopAsset; newAsset: LaptopAsset; operationId: string }> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para realizar cambio rápido de equipo.');
  }
  if (input.oldAssetId === input.newAssetId) {
    throw new Error('El equipo nuevo debe ser distinto al equipo actual.');
  }
  if (!input.reason.trim()) {
    throw new Error('Debe indicar el motivo del cambio de equipo.');
  }

  const oldAsset = await dbGetById<LaptopAsset>('assets', input.oldAssetId);
  const newAsset = await dbGetById<LaptopAsset>('assets', input.newAssetId);

  if (!oldAsset || oldAsset.deletedAt) throw new Error('Equipo actual no encontrado.');
  if (!newAsset || newAsset.deletedAt) throw new Error('Equipo nuevo no encontrado.');
  if (oldAsset.primaryStatus !== 'ASIGNADO' || !oldAsset.assignedUser) {
    throw new Error('El equipo anterior no se encuentra ASIGNADO.');
  }
  if (newAsset.primaryStatus !== 'DISPONIBLE' || newAsset.isLoaned || newAsset.isLost) {
    throw new Error(`El equipo nuevo (${newAsset.serial}) no está disponible para sustitución.`);
  }

  const collab = oldAsset.assignedUser;
  const actor = getCurrentActorSignature();
  const operationId = generateId('swap');

  const updatedOld: LaptopAsset = {
    ...oldAsset,
    primaryStatus: input.oldGoesToMaintenance ? 'MANTENIMIENTO_INTERIOR' : 'DISPONIBLE',
    assignedUser: null,
    isLeader: false,
    telework: { isActive: false },
    missingPhotoAlert: false,
    missingCedulaAlert: false,
    updatedAt: actor.timestamp,
  };

  const updatedNew: LaptopAsset = {
    ...newAsset,
    primaryStatus: 'ASIGNADO',
    assignedUser: {
      collaboratorId: collab.collaboratorId,
      fullName: collab.fullName,
      cedula: collab.cedula,
      department: collab.department,
      position: collab.position,
      photoUrl: collab.photoUrl,
      photoFileId: collab.photoFileId,
      assignedAt: actor.timestamp,
    },
    isLeader: oldAsset.isLeader,
    telework: oldAsset.telework.isActive ? { ...oldAsset.telework, updatedAt: actor.timestamp } : { isActive: false },
    missingPhotoAlert: !collab.photoUrl,
    missingCedulaAlert: !isValidCedula(collab.cedula),
    updatedAt: actor.timestamp,
  };

  const evtOld: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: updatedOld.id,
    assetSerial: updatedOld.serial,
    assetConsecutive: updatedOld.consecutiveNumber,
    eventType: 'CAMBIO_EQUIPO',
    description: `Cambio rápido (Salida): liberado de ${collab.fullName} y sustituido por #${updatedNew.consecutiveNumber} (${updatedNew.serial}). Motivo: ${input.reason}. Estado físico: ${input.oldPhysicalCondition}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    operationId,
    metadata: {
      direction: 'OUT',
      replacementSerial: updatedNew.serial,
      replacementConsecutive: updatedNew.consecutiveNumber,
      collaborator: collab.fullName,
      reason: input.reason,
      oldPhysicalCondition: input.oldPhysicalCondition,
      sentToMaintenance: Boolean(input.oldGoesToMaintenance),
      observations: input.observations || '',
    },
  };

  const evtNew: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: updatedNew.id,
    assetSerial: updatedNew.serial,
    assetConsecutive: updatedNew.consecutiveNumber,
    eventType: 'CAMBIO_EQUIPO',
    description: `Cambio rápido (Entrada): asignado a ${collab.fullName} (${collab.cedula || 'sin cédula'}) en sustitución de #${updatedOld.consecutiveNumber} (${updatedOld.serial}). Motivo: ${input.reason}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    operationId,
    metadata: {
      direction: 'IN',
      previousSerial: updatedOld.serial,
      previousConsecutive: updatedOld.consecutiveNumber,
      collaborator: collab.fullName,
      reason: input.reason,
      observations: input.observations || '',
    },
  };

  await dbRunTransaction(['assets', 'history'], (stores) => {
    stores.assets.put(updatedOld);
    stores.assets.put(updatedNew);
    stores.history.put(evtOld);
    stores.history.put(evtNew);
  });

  await syncCollaboratorMissingDataTasks();

  return { oldAsset: updatedOld, newAsset: updatedNew, operationId };
}

/**
 * Registers a collaborator separation (Baja / Renuncia).
 * Strictly blocks finalizing if the collaborator still has active assigned laptops.
 */
export async function registerCollaboratorSeparation(input: {
  collaboratorName: string;
  cedula: string;
  department: string;
  type: 'BAJA' | 'RENUNCIA';
  effectiveDate: string;
  reason: string;
  observations: string;
}): Promise<CollaboratorRecord> {
  if (!hasRole(['SUPER_ADMIN', 'IT', 'RRHH'])) {
    throw new Error('No tiene permisos para registrar bajas o renuncias.');
  }

  const allAssets = await dbGetAll<LaptopAsset>('assets');
  const normName = normalizeText(input.collaboratorName);
  const normCed = normalizeCedula(input.cedula);

  const activeAssigned = allAssets.filter((a) => {
    if (a.deletedAt || a.primaryStatus !== 'ASIGNADO' || !a.assignedUser) return false;
    if (normCed && a.assignedUser.cedula && normalizeCedula(a.assignedUser.cedula) === normCed) {
      return true;
    }
    return normalizeText(a.assignedUser.fullName) === normName;
  });

  if (activeAssigned.length > 0) {
    throw new Error(
      `No se puede finalizar la ${input.type.toLowerCase()} porque el colaborador aún tiene ${activeAssigned.length} equipo(s) asignado(s): ${activeAssigned.map((a) => a.serial).join(', ')}. Libere o documente cada equipo primero.`
    );
  }

  const actor = getCurrentActorSignature();
  const collabs = await listCollaborators();
  const existing = collabs.find(
    (c) =>
      (normCed && normalizeCedula(c.cedula) === normCed) ||
      normalizeText(c.fullName) === normName
  );

  const record: CollaboratorRecord = existing
    ? {
        ...existing,
        employmentStatus: input.type,
        separationDate: input.effectiveDate,
        separationReason: input.reason,
        updatedAt: actor.timestamp,
      }
    : {
        id: generateId('col'),
        fullName: input.collaboratorName.trim(),
        cedula: normCed,
        department: input.department.trim(),
        position: 'Operador',
        employmentStatus: input.type,
        separationDate: input.effectiveDate,
        separationReason: input.reason,
        createdAt: actor.timestamp,
        updatedAt: actor.timestamp,
      };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'BAJA_RENUNCIA',
    description: `${input.type} registrada para ${record.fullName} (${record.cedula || 'sin cédula'}) — Fecha efectiva: ${input.effectiveDate}. Motivo: ${input.reason}.${input.observations ? ` Obs: ${input.observations}` : ''}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      collaboratorName: record.fullName,
      cedula: record.cedula,
      type: input.type,
      effectiveDate: input.effectiveDate,
      reason: input.reason,
      observations: input.observations,
    },
  };

  await dbRunTransaction(['collaborators', 'history'], (stores) => {
    stores.collaborators.put(record);
    stores.history.put(evt);
  });

  return record;
}
