import type { InventoryHistoryEvent, LaptopAsset, TeleworkAuthorizationType } from '../types';
import type { TeleworkHistoryRecord } from '../types/extended';
import { getCurrentActorSignature, hasRole } from './authService';
import {
  fromManaguaInputToISO,
  getDaysFromTodayNicaragua,
  getMinutesUntilManagua,
} from './clockService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbRunTransaction } from './db/indexedDbRepository';
import { isValidCedula, normalizeCedula } from './validationService';

export async function listTeleworkHistory(): Promise<TeleworkHistoryRecord[]> {
  const all = await dbGetAll<TeleworkHistoryRecord>('teleworkHistory');
  return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export type TeleworkAlertStatus =
  | 'INDEFINIDA'
  | 'SIN_FECHA'
  | 'VENCIDA'
  | 'MENOS_1_HORA'
  | '7_DIAS'
  | '15_DIAS'
  | '30_DIAS'
  | 'VIGENTE';

export function getTeleworkAlertStatus(
  endDate?: string,
  isIndefinite?: boolean,
  now: Date = new Date()
): TeleworkAlertStatus {
  if (isIndefinite) return 'INDEFINIDA';
  if (!endDate) return 'SIN_FECHA';

  const mins = getMinutesUntilManagua(endDate, now);
  if (mins !== null) {
    if (mins <= 0) return 'VENCIDA';
    if (mins < 60) return 'MENOS_1_HORA';
  }

  const days = getDaysFromTodayNicaragua(endDate);
  if (days < 0) return 'VENCIDA';
  if (days <= 7) return '7_DIAS';
  if (days <= 15) return '15_DIAS';
  if (days <= 30) return '30_DIAS';
  return 'VIGENTE';
}

export async function activateOrRenewTelework(input: {
  assetId: string;
  startDate: string; // YYYY-MM-DDTHH:mm (Managua) or ISO
  endDate: string;
  isIndefinite?: boolean;
  outsideRouji?: boolean;
  externalCollaborator?: {
    fullName: string;
    cedula: string;
    department: string;
    position?: string;
  };
  authorizationReference: string;
  observations: string;
  authorizationType?: TeleworkAuthorizationType;
  action: 'ACTIVACION' | 'RENOVACION' | 'MODIFICACION';
}): Promise<LaptopAsset> {
  if (!hasRole(['SUPER_ADMIN', 'RRHH'])) {
    throw new Error('Solo RRHH o Super Admin pueden gestionar autorizaciones de teletrabajo.');
  }

  const startISO = fromManaguaInputToISO(input.startDate, false);
  if (!startISO) throw new Error('La fecha y hora de inicio (America/Managua) es obligatoria.');

  const isIndefinite = Boolean(input.isIndefinite);
  const endISO = isIndefinite || !input.endDate ? '' : fromManaguaInputToISO(input.endDate, true);

  if (!isIndefinite && endISO && new Date(endISO).getTime() <= new Date(startISO).getTime()) {
    throw new Error('La fecha y hora de vencimiento debe ser posterior a la de inicio.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');

  const authType: TeleworkAuthorizationType =
    input.authorizationType || asset.telework?.authorizationType || 'ESTANDAR';

  if (isIndefinite && authType !== 'LIDER') {
    throw new Error('Las autorizaciones indefinidas aplican únicamente para líderes.');
  }

  const isOutside = Boolean(input.outsideRouji);
  let employeeName = asset.assignedUser?.fullName || '';
  let employeeCedula = asset.assignedUser?.cedula || '';
  let department = asset.assignedUser?.department || '';
  let externalSnapshot: LaptopAsset['telework']['externalCollaborator'] = undefined;

  if (isOutside) {
    const ext = input.externalCollaborator;
    if (!ext?.fullName?.trim()) {
      throw new Error('Ingrese el nombre completo del colaborador fuera de Rouji.');
    }
    if (!ext?.cedula?.trim() || !isValidCedula(ext.cedula)) {
      throw new Error('La cédula debe cumplir el formato válido 000-000000-0000A.');
    }
    if (!ext?.department?.trim()) {
      throw new Error('Indique el departamento del colaborador fuera de Rouji.');
    }
    employeeName = ext.fullName.trim();
    employeeCedula = normalizeCedula(ext.cedula);
    department = ext.department.trim();
    externalSnapshot = {
      fullName: employeeName,
      cedula: employeeCedula,
      department,
      position: ext.position?.trim() || '',
      outsideRouji: true,
    };
  } else {
    if (asset.primaryStatus !== 'ASIGNADO' || !asset.assignedUser) {
      throw new Error(
        'Para equipos no asignados active la opción "Colaborador fuera de Rouji" o seleccione una laptop ASIGNADA.'
      );
    }
    if (employeeCedula && !isValidCedula(employeeCedula)) {
      throw new Error(
        `La cédula registrada (${employeeCedula}) no cumple el formato 000-000000-0000A. Actualice la ficha antes de autorizar.`
      );
    }
  }

  if (authType === 'LIDER' && !asset.isLeader && !isOutside) {
    throw new Error(
      'Este colaborador/equipo no tiene activa la condición de líder (isLeader). Habilítela antes de crear teletrabajo para líderes.'
    );
  }

  const typeLabel = authType === 'LIDER' ? 'líder' : 'estándar';
  const actor = getCurrentActorSignature();
  const updatedAsset: LaptopAsset = {
    ...asset,
    telework: {
      isActive: true,
      authorizationType: authType,
      isIndefinite,
      externalCollaborator: externalSnapshot,
      authorizedBy: actor.fullName,
      authorizationReference: input.authorizationReference.trim(),
      department,
      startDate: startISO,
      endDate: endISO,
      notes: input.observations.trim(),
      createdAt: asset.telework.createdAt || actor.timestamp,
      updatedAt: actor.timestamp,
    },
    updatedAt: actor.timestamp,
  };

  const histRecord: TeleworkHistoryRecord = {
    id: generateId('tw'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    authorizationType: authType,
    isIndefinite,
    outsideRouji: isOutside,
    action: input.action,
    employeeName,
    employeeCedula,
    department,
    startDate: startISO,
    endDate: endISO,
    authorizationReference: input.authorizationReference.trim(),
    reason: `${input.action} (${typeLabel}${isIndefinite ? ', indefinido' : ''}${isOutside ? ', fuera de Rouji' : ''})`,
    observations: input.observations.trim(),
    actor,
    timestamp: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'TELETRABAJO',
    description: `${input.action} de teletrabajo (${typeLabel}${isOutside ? ', fuera de Rouji' : ''}) para ${employeeName} (${isIndefinite ? 'Indefinido' : `${startISO} → ${endISO || 'Sin vencimiento'}`}). Ref: ${input.authorizationReference || '—'}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      action: input.action,
      authorizationType: authType,
      isIndefinite,
      outsideRouji: isOutside,
      startDate: startISO,
      endDate: endISO,
      authorizationReference: input.authorizationReference,
    },
  };

  await dbRunTransaction(['assets', 'teleworkHistory', 'history'], (stores) => {
    stores.assets.put(updatedAsset);
    stores.teleworkHistory.put(histRecord);
    stores.history.put(evt);
  });

  return updatedAsset;
}

export async function deactivateTelework(input: {
  assetId: string;
  reason: string;
  effectiveDate: string;
  observations: string;
}): Promise<LaptopAsset> {
  if (!hasRole(['SUPER_ADMIN', 'RRHH'])) {
    throw new Error('Solo RRHH o Super Admin pueden finalizar autorizaciones de teletrabajo.');
  }
  if (!input.reason.trim()) throw new Error('Debe indicar el motivo de finalización.');

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');
  if (!asset.telework?.isActive) {
    throw new Error('El equipo no tiene una autorización de teletrabajo activa.');
  }

  const actor = getCurrentActorSignature();
  const prev = asset.telework;
  const effISO = input.effectiveDate ? fromManaguaInputToISO(input.effectiveDate, true) : actor.timestamp;

  const updatedAsset: LaptopAsset = {
    ...asset,
    telework: {
      ...prev,
      isActive: false,
      updatedAt: actor.timestamp,
    },
    updatedAt: actor.timestamp,
  };

  const employeeName =
    prev.externalCollaborator?.fullName || asset.assignedUser?.fullName || 'Colaborador anterior';
  const employeeCedula =
    prev.externalCollaborator?.cedula || asset.assignedUser?.cedula || '';

  const histRecord: TeleworkHistoryRecord = {
    id: generateId('tw'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    authorizationType: prev.authorizationType || 'ESTANDAR',
    isIndefinite: prev.isIndefinite,
    outsideRouji: Boolean(prev.externalCollaborator),
    action: 'FINALIZACION',
    employeeName,
    employeeCedula,
    department: prev.department || prev.externalCollaborator?.department || asset.assignedUser?.department || '',
    startDate: prev.startDate || '',
    endDate: effISO || prev.endDate || '',
    authorizationReference: prev.authorizationReference || '',
    reason: input.reason.trim(),
    observations: input.observations.trim(),
    actor,
    timestamp: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'TELETRABAJO',
    description: `Teletrabajo finalizado (${input.effectiveDate || 'Hoy'}). Motivo: ${input.reason.trim()}. ${input.observations.trim()}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { reason: input.reason, effectiveDate: effISO },
  };

  await dbRunTransaction(['assets', 'teleworkHistory', 'history'], (stores) => {
    stores.assets.put(updatedAsset);
    stores.teleworkHistory.put(histRecord);
    stores.history.put(evt);
  });

  return updatedAsset;
}

/**
 * Automatically expires active non-indefinite telework authorizations whose exact
 * America/Managua expiration timestamp has already passed.
 */
export async function autoExpireOverdueTeleworks(): Promise<number> {
  const assets = await dbGetAll<LaptopAsset>('assets');
  const now = new Date();
  let expiredCount = 0;

  for (const asset of assets) {
    if (asset.deletedAt || !asset.telework?.isActive) continue;
    if (asset.telework.isIndefinite || !asset.telework.endDate) continue;

    const mins = getMinutesUntilManagua(asset.telework.endDate, now);
    if (mins === null || mins > 0) continue;

    const prev = asset.telework;
    const nowISO = now.toISOString();
    const systemActor = {
      id: '__SYSTEM_CLOCK__',
      username: 'sistema',
      fullName: 'Expiración automática (America/Managua)',
      role: 'SUPER_ADMIN' as const,
      timestamp: nowISO,
      timezone: 'America/Managua' as const,
    };

    const updatedAsset: LaptopAsset = {
      ...asset,
      telework: {
        ...prev,
        isActive: false,
        updatedAt: nowISO,
      },
      updatedAt: nowISO,
    };

    const histRecord: TeleworkHistoryRecord = {
      id: generateId('tw'),
      assetId: asset.id,
      assetSerial: asset.serial,
      assetConsecutive: asset.consecutiveNumber,
      authorizationType: prev.authorizationType || 'ESTANDAR',
      isIndefinite: false,
      outsideRouji: Boolean(prev.externalCollaborator),
      expiredAutomatically: true,
      action: 'FINALIZACION',
      employeeName:
        prev.externalCollaborator?.fullName || asset.assignedUser?.fullName || 'Colaborador',
      employeeCedula: prev.externalCollaborator?.cedula || asset.assignedUser?.cedula || '',
      department: prev.department || asset.assignedUser?.department || '',
      startDate: prev.startDate || '',
      endDate: prev.endDate || '',
      authorizationReference: prev.authorizationReference || '',
      reason: 'Expiración automática al alcanzar la fecha/hora de vencimiento.',
      observations: 'Cerrada automáticamente según hora oficial America/Managua.',
      actor: systemActor,
      timestamp: nowISO,
    };

    const evt: InventoryHistoryEvent = {
      id: generateId('evt'),
      assetId: asset.id,
      assetSerial: asset.serial,
      assetConsecutive: asset.consecutiveNumber,
      eventType: 'TELETRABAJO',
      description: `Teletrabajo expirado automáticamente para ${histRecord.employeeName} (vencimiento alcanzado en America/Managua).`,
      actorId: systemActor.id,
      actorUsername: systemActor.username,
      actorFullName: systemActor.fullName,
      actorRole: systemActor.role,
      timestamp: nowISO,
      isSilentEdit: false,
      metadata: { expiredAutomatically: true, endDate: prev.endDate },
    };

    await dbRunTransaction(['assets', 'teleworkHistory', 'history'], (stores) => {
      stores.assets.put(updatedAsset);
      stores.teleworkHistory.put(histRecord);
      stores.history.put(evt);
    });
    expiredCount++;
  }

  return expiredCount;
}
