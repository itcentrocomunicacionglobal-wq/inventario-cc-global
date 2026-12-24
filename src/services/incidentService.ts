import type { InventoryHistoryEvent, LaptopAsset, PrimaryStatus } from '../types';
import type { IncidentRecord, IncidentStatus, IncidentTimelineEntry } from '../types/extended';
import { getCurrentActorSignature, hasRole } from './authService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbRunTransaction } from './db/indexedDbRepository';

export async function listIncidents(): Promise<IncidentRecord[]> {
  const all = await dbGetAll<IncidentRecord>('incidents');
  return all.sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
}

export async function reportLostEquipment(input: {
  assetId: string;
  reportedByName: string;
  reason: string;
  lastKnownLocation: string;
  circumstances: string;
  policeReportNumber?: string;
  authorityReported?: string;
  relatedContacts?: string;
  observations: string;
}): Promise<IncidentRecord> {
  if (!hasRole(['SUPER_ADMIN', 'IT', 'RRHH'])) {
    throw new Error('No tiene permisos para reportar pérdidas.');
  }
  if (!input.reportedByName.trim() || !input.reason.trim() || !input.circumstances.trim()) {
    throw new Error('Complete quien reporta, el motivo y las circunstancias del incidente.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');

  const allIncidents = await listIncidents();
  const activeInc = allIncidents.find(
    (inc) => inc.assetId === asset.id && !['RECUPERADA', 'CERRADA'].includes(inc.status)
  );
  if (activeInc) {
    throw new Error(
      `El equipo ${asset.serial} ya tiene una incidencia de pérdida activa (${activeInc.incidentCode}).`
    );
  }

  const actor = getCurrentActorSignature();
  const initialEntry: IncidentTimelineEntry = {
    id: generateId('tl'),
    timestamp: actor.timestamp,
    actor,
    status: 'REPORTADA',
    description: `Reporte inicial de pérdida: ${input.reason.trim()}`,
    observations: input.observations.trim(),
  };

  const incident: IncidentRecord = {
    id: generateId('inc'),
    incidentCode: `PER-${String(allIncidents.length + 1).padStart(4, '0')}`,
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    brand: asset.brand,
    exactModel: asset.exactModel,
    previousPrimaryStatus: asset.primaryStatus,
    previousAssignedName: asset.assignedUser?.fullName,
    previousAssignedCedula: asset.assignedUser?.cedula,
    department: asset.assignedUser?.department || asset.location || 'Sin asignar',
    reportedAt: actor.timestamp,
    reportedByName: input.reportedByName.trim(),
    registeredBy: actor,
    reason: input.reason.trim(),
    lastKnownLocation: input.lastKnownLocation.trim(),
    circumstances: input.circumstances.trim(),
    policeReportNumber: input.policeReportNumber?.trim(),
    authorityReported: input.authorityReported?.trim(),
    relatedContacts: input.relatedContacts?.trim(),
    observations: input.observations.trim(),
    status: 'REPORTADA',
    timeline: [initialEntry],
    createdAt: actor.timestamp,
    updatedAt: actor.timestamp,
  };

  // Per 17.2: primaryStatus is preserved (ASIGNADO / DISPONIBLE / MANTENIMIENTO_INTERIOR); isLost is toggled independently.
  const updatedAsset: LaptopAsset = {
    ...asset,
    isLost: true,
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'PERDIDA',
    description: `Pérdida reportada (${incident.incidentCode}). Reporta: ${incident.reportedByName}. Motivo: ${incident.reason}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      incidentId: incident.id,
      incidentCode: incident.incidentCode,
      lastKnownLocation: incident.lastKnownLocation,
      policeReportNumber: incident.policeReportNumber,
    },
  };

  await dbRunTransaction(['incidents', 'assets', 'history'], (stores) => {
    stores.incidents.put(incident);
    stores.assets.put(updatedAsset);
    stores.history.put(evt);
  });

  return incident;
}

export async function addIncidentFollowUp(input: {
  incidentId: string;
  status: IncidentStatus;
  description: string;
  result?: string;
  nextAction?: string;
  observations?: string;
}): Promise<IncidentRecord> {
  if (!hasRole(['SUPER_ADMIN', 'IT', 'RRHH'])) {
    throw new Error('No tiene permisos para actualizar incidencias.');
  }
  const inc = await dbGetById<IncidentRecord>('incidents', input.incidentId);
  if (!inc) throw new Error('Incidencia no encontrada.');

  const actor = getCurrentActorSignature();
  const entry: IncidentTimelineEntry = {
    id: generateId('tl'),
    timestamp: actor.timestamp,
    actor,
    status: input.status,
    description: input.description.trim(),
    result: input.result?.trim(),
    nextAction: input.nextAction?.trim(),
    observations: input.observations?.trim(),
  };

  const updated: IncidentRecord = {
    ...inc,
    status: input.status,
    timeline: [entry, ...inc.timeline],
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: inc.assetId,
    assetSerial: inc.assetSerial,
    assetConsecutive: inc.assetConsecutive,
    eventType: 'PERDIDA',
    description: `Actualización en incidencia ${inc.incidentCode} (${input.status}): ${input.description.trim()}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { incidentId: inc.id, status: input.status },
  };

  await dbRunTransaction(['incidents', 'history'], (stores) => {
    stores.incidents.put(updated);
    stores.history.put(evt);
  });

  return updated;
}

export async function recoverLostEquipment(input: {
  incidentId: string;
  recoveredByName: string;
  physicalCondition: string;
  accessoriesReceived: string;
  resultingStatus: PrimaryStatus;
  notes: string;
}): Promise<IncidentRecord> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('Solo IT o Super Admin pueden documentar la recuperación física de un equipo.');
  }
  const inc = await dbGetById<IncidentRecord>('incidents', input.incidentId);
  if (!inc) throw new Error('Incidencia no encontrada.');
  const asset = await dbGetById<LaptopAsset>('assets', inc.assetId);
  if (!asset) throw new Error('Equipo vinculado no encontrado.');

  const actor = getCurrentActorSignature();
  const entry: IncidentTimelineEntry = {
    id: generateId('tl'),
    timestamp: actor.timestamp,
    actor,
    status: 'RECUPERADA',
    description: `Equipo recuperado y entregado por ${input.recoveredByName.trim()}. Estado físico: ${input.physicalCondition.trim()}. Estado asignado: ${input.resultingStatus}.`,
    observations: input.notes.trim(),
  };

  const updatedInc: IncidentRecord = {
    ...inc,
    status: 'RECUPERADA',
    timeline: [entry, ...inc.timeline],
    recovery: {
      recoveredAt: actor.timestamp,
      recoveredByName: input.recoveredByName.trim(),
      receivedBy: actor,
      physicalCondition: input.physicalCondition.trim(),
      accessoriesReceived: input.accessoriesReceived.trim(),
      resultingStatus: input.resultingStatus,
      notes: input.notes.trim(),
    },
    updatedAt: actor.timestamp,
  };

  const updatedAsset: LaptopAsset = {
    ...asset,
    isLost: false,
    primaryStatus: input.resultingStatus,
    assignedUser: input.resultingStatus === 'ASIGNADO' ? asset.assignedUser : null,
    missingPhotoAlert: input.resultingStatus === 'ASIGNADO' ? !asset.assignedUser?.photoUrl : false,
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'RECUPERACION',
    description: `Equipo recuperado (${inc.incidentCode}). Entregado por: ${input.recoveredByName.trim()}. Estado físico: ${input.physicalCondition}. Nuevo estado: ${input.resultingStatus}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { incidentId: inc.id, resultingStatus: input.resultingStatus },
  };

  await dbRunTransaction(['incidents', 'assets', 'history'], (stores) => {
    stores.incidents.put(updatedInc);
    stores.assets.put(updatedAsset);
    stores.history.put(evt);
  });

  return updatedInc;
}
