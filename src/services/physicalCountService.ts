import type { InventoryHistoryEvent, LaptopAsset, PrimaryStatus } from '../types';
import type {
  AuditDiscrepancyItem,
  ExpectedAssetSnapshot,
  PhysicalAuditRecord,
  PhysicalCountReading,
  PhysicalCountSession,
  PhysicalCountSessionStatus,
} from '../types/extended';
import { getCurrentActorSignature, hasRole } from './authService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbPut, dbRunTransaction } from './db/indexedDbRepository';
import { normalizeSerial, normalizeText } from './validationService';

export async function listPhysicalCountSessions(): Promise<PhysicalCountSession[]> {
  const all = await dbGetAll<PhysicalCountSession>('physicalCounts');
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function listPhysicalAudits(): Promise<PhysicalAuditRecord[]> {
  const all = await dbGetAll<PhysicalAuditRecord>('physicalAudits');
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createPhysicalCountSession(input: {
  name: string;
  departmentOrLocation: string;
  areaToReview: string;
  scopeType: 'TODO' | 'DEPARTAMENTO' | 'ESTADO' | 'MARCA';
  scopeValue: string;
  observations: string;
}): Promise<PhysicalCountSession> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('Solo IT o Super Admin pueden crear sesiones de conteo físico.');
  }
  if (!input.name.trim()) throw new Error('Ingrese el nombre de la sesión.');

  const assets = (await dbGetAll<LaptopAsset>('assets')).filter((a) => !a.deletedAt);

  const scoped = assets.filter((a) => {
    if (input.scopeType === 'TODO') return true;
    if (input.scopeType === 'ESTADO') return a.primaryStatus === input.scopeValue;
    if (input.scopeType === 'MARCA') return normalizeText(a.brand) === normalizeText(input.scopeValue);
    if (input.scopeType === 'DEPARTAMENTO') {
      return normalizeText(a.assignedUser?.department || '') === normalizeText(input.scopeValue);
    }
    return true;
  });

  const expectedAssets: ExpectedAssetSnapshot[] = scoped.map((a) => ({
    assetId: a.id,
    serial: a.serial,
    consecutiveNumber: a.consecutiveNumber,
    brand: a.brand,
    exactModel: a.exactModel,
    primaryStatus: a.primaryStatus,
    expectedLocation: a.assignedUser?.department || a.location || 'Bodega IT',
    assignedName: a.assignedUser?.fullName,
    department: a.assignedUser?.department,
  }));

  const existing = await listPhysicalCountSessions();
  const actor = getCurrentActorSignature();

  const session: PhysicalCountSession = {
    id: generateId('cnt'),
    sessionCode: `CF-${String(existing.length + 1).padStart(4, '0')}`,
    name: input.name.trim(),
    startedAt: actor.timestamp,
    responsible: actor,
    departmentOrLocation: input.departmentOrLocation.trim() || 'General',
    areaToReview: input.areaToReview.trim() || 'Todas las áreas',
    scopeType: input.scopeType,
    scopeValue: input.scopeValue,
    observations: input.observations.trim(),
    status: 'EN_PROCESO',
    expectedAssets,
    readings: [],
    createdAt: actor.timestamp,
    updatedAt: actor.timestamp,
  };

  await dbRunTransaction(['physicalCounts', 'history'], (stores) => {
    stores.physicalCounts.put(session);
    const evt: InventoryHistoryEvent = {
      id: generateId('evt'),
      assetId: '__SYSTEM__',
      eventType: 'ALTA',
      description: `Sesión de conteo físico creada: ${session.sessionCode} — ${session.name} (${expectedAssets.length} equipos esperados).`,
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: actor.timestamp,
      isSilentEdit: false,
    };
    stores.history.put(evt);
  });

  return session;
}

export async function processScanReading(input: {
  sessionId: string;
  rawInput: string;
  foundLocation: string;
  observations: string;
}): Promise<{ session: PhysicalCountSession; reading: PhysicalCountReading }> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('Solo IT o Super Admin pueden registrar lecturas de conteo.');
  }

  const session = await dbGetById<PhysicalCountSession>('physicalCounts', input.sessionId);
  if (!session) throw new Error('Sesión de conteo no encontrada.');
  if (session.status !== 'EN_PROCESO') {
    throw new Error('La sesión debe estar EN_PROCESO para aceptar lecturas.');
  }

  const raw = input.rawInput.trim();
  if (!raw) throw new Error('Ingrese o escanee un serial, consecutivo o código QR.');

  // Parse possible QR payload format: CCGLOBAL|ID|SERIAL|CONSECUTIVE
  // or combined tag format: "HK4D3R1 160" / "160 HK4D3R1" / "HK4D3R1,160"
  let candidateSerial = raw;
  let candidateConsecutive: number | null = null;
  let candidateId: string | null = null;

  if (raw.toUpperCase().startsWith('CCGLOBAL|')) {
    const parts = raw.split('|');
    candidateId = parts[1] || null;
    candidateSerial = parts[2] || raw;
    if (parts[3] && /^\d+$/.test(parts[3])) {
      candidateConsecutive = Number(parts[3]);
    }
  } else if (/^#?\d+$/.test(raw)) {
    candidateConsecutive = Number(raw.replace('#', ''));
    candidateSerial = '';
  } else {
    const tokens = raw.split(/[\s,;\t]+/).map((t) => t.trim()).filter(Boolean);
    if (tokens.length >= 2) {
      const numericToken = tokens.find((t) => /^#?\d+$/.test(t));
      const serialToken = tokens.find((t) => !/^#?\d+$/.test(t));
      if (serialToken && numericToken) {
        candidateSerial = serialToken;
        candidateConsecutive = Number(numericToken.replace('#', ''));
      }
    }
  }

  const normSerial = normalizeSerial(candidateSerial);
  const allAssets = (await dbGetAll<LaptopAsset>('assets')).filter((a) => !a.deletedAt);

  let matches: LaptopAsset[] = [];
  if (candidateId) {
    matches = allAssets.filter((a) => a.id === candidateId);
  }
  if (matches.length === 0 && normSerial) {
    matches = allAssets.filter((a) => normalizeSerial(a.serial) === normSerial);
  }
  if (matches.length === 0 && candidateConsecutive !== null) {
    matches = allAssets.filter((a) => a.consecutiveNumber === candidateConsecutive);
  }

  const actor = getCurrentActorSignature();
  const readOrder = session.readings.length + 1;

  let reading: PhysicalCountReading;

  if (matches.length === 0) {
    reading = {
      id: generateId('rd'),
      readOrder,
      rawInput: raw,
      serial: normSerial || raw.toUpperCase(),
      foundLocation: input.foundLocation.trim() || session.departmentOrLocation,
      result: 'NO_IDENTIFICADO',
      isDuplicate: false,
      observations: input.observations.trim(),
      timestamp: actor.timestamp,
      actor,
    };
  } else if (matches.length > 1) {
    reading = {
      id: generateId('rd'),
      readOrder,
      rawInput: raw,
      serial: normSerial || raw.toUpperCase(),
      foundLocation: input.foundLocation.trim() || session.departmentOrLocation,
      result: 'AMBIGUO',
      isDuplicate: false,
      observations: input.observations.trim() || `Múltiples coincidencias (${matches.length}).`,
      timestamp: actor.timestamp,
      actor,
    };
  } else {
    const asset = matches[0];
    const prior = session.readings.find((r) => r.matchedAssetId === asset.id && !r.isDuplicate);
    const expectedSnap = session.expectedAssets.find((e) => e.assetId === asset.id);
    const expectedLoc = expectedSnap?.expectedLocation || asset.assignedUser?.department || asset.location || 'Bodega IT';
    const foundLoc = input.foundLocation.trim() || expectedLoc;
    const isDifferentLocation =
      normalizeText(foundLoc) !== '' &&
      normalizeText(expectedLoc) !== '' &&
      normalizeText(foundLoc) !== normalizeText(expectedLoc);

    reading = {
      id: generateId('rd'),
      readOrder,
      rawInput: raw,
      matchedAssetId: asset.id,
      serial: asset.serial,
      consecutiveNumber: asset.consecutiveNumber,
      brand: asset.brand,
      exactModel: asset.exactModel,
      expectedLocation: expectedLoc,
      foundLocation: foundLoc,
      inventoryStatus: asset.primaryStatus,
      result: prior ? 'DUPLICADO' : isDifferentLocation ? 'UBICACION_DIFERENTE' : 'ENCONTRADO',
      isDuplicate: Boolean(prior),
      firstReadingId: prior?.id,
      observations: input.observations.trim(),
      timestamp: actor.timestamp,
      actor,
    };
  }

  const updated: PhysicalCountSession = {
    ...session,
    readings: [reading, ...session.readings],
    updatedAt: actor.timestamp,
  };

  await dbPut('physicalCounts', updated);
  return { session: updated, reading };
}

export interface BulkScanSummary {
  totalLines: number;
  added: number;
  found: number;
  outOfScope: number;
  duplicatesSkipped: number;
  unidentified: number;
  ambiguous: number;
}

export async function processBulkScanReadings(input: {
  sessionId: string;
  bulkText: string;
  foundLocation: string;
  observations: string;
}): Promise<{ session: PhysicalCountSession; summary: BulkScanSummary }> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('Solo IT o Super Admin pueden registrar lecturas de conteo.');
  }

  const lines = input.bulkText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    throw new Error('Pegue al menos una línea con serial, consecutivo o etiqueta combinada.');
  }

  const initialSession = await dbGetById<PhysicalCountSession>('physicalCounts', input.sessionId);
  if (!initialSession) throw new Error('Sesión de conteo no encontrada.');
  if (initialSession.status !== 'EN_PROCESO') {
    throw new Error('La sesión debe estar EN_PROCESO para aceptar lecturas.');
  }

  const allAssets = (await dbGetAll<LaptopAsset>('assets')).filter((a) => !a.deletedAt);
  const expectedSet = new Set(initialSession.expectedAssets.map((e) => e.assetId));
  const seenAssetIds = new Set(
    initialSession.readings
      .filter((r) => !r.isDuplicate && r.matchedAssetId)
      .map((r) => r.matchedAssetId!)
  );
  const seenUnidentified = new Set(
    initialSession.readings
      .filter((r) => r.result === 'NO_IDENTIFICADO')
      .map((r) => normalizeSerial(r.serial))
  );

  const actor = getCurrentActorSignature();
  const newReadings: PhysicalCountReading[] = [];
  let readOrder = initialSession.readings.length;

  const summary: BulkScanSummary = {
    totalLines: lines.length,
    added: 0,
    found: 0,
    outOfScope: 0,
    duplicatesSkipped: 0,
    unidentified: 0,
    ambiguous: 0,
  };

  for (const raw of lines) {
    let candidateSerial = raw;
    let candidateConsecutive: number | null = null;
    let candidateId: string | null = null;

    if (raw.toUpperCase().startsWith('CCGLOBAL|')) {
      const parts = raw.split('|');
      candidateId = parts[1] || null;
      candidateSerial = parts[2] || raw;
      if (parts[3] && /^\d+$/.test(parts[3])) {
        candidateConsecutive = Number(parts[3]);
      }
    } else if (/^#?\d+$/.test(raw)) {
      candidateConsecutive = Number(raw.replace('#', ''));
      candidateSerial = '';
    } else {
      const tokens = raw.split(/[\s,;\t]+/).map((t) => t.trim()).filter(Boolean);
      if (tokens.length >= 2) {
        const numericToken = tokens.find((t) => /^#?\d+$/.test(t));
        const serialToken = tokens.find((t) => !/^#?\d+$/.test(t));
        if (serialToken && numericToken) {
          candidateSerial = serialToken;
          candidateConsecutive = Number(numericToken.replace('#', ''));
        }
      }
    }

    const normSerial = normalizeSerial(candidateSerial);
    let matches: LaptopAsset[] = [];
    if (candidateId) {
      matches = allAssets.filter((a) => a.id === candidateId);
    }
    if (matches.length === 0 && normSerial) {
      matches = allAssets.filter((a) => normalizeSerial(a.serial) === normSerial);
    }
    if (matches.length === 0 && candidateConsecutive !== null) {
      matches = allAssets.filter((a) => a.consecutiveNumber === candidateConsecutive);
    }

    if (matches.length === 0) {
      const key = normSerial || raw.toUpperCase();
      if (seenUnidentified.has(key)) {
        summary.duplicatesSkipped++;
        continue;
      }
      seenUnidentified.add(key);
      readOrder++;
      newReadings.push({
        id: generateId('rd'),
        readOrder,
        rawInput: raw,
        serial: key,
        foundLocation: input.foundLocation.trim() || initialSession.departmentOrLocation,
        result: 'NO_IDENTIFICADO',
        isDuplicate: false,
        observations: input.observations.trim() || 'Carga masiva',
        timestamp: actor.timestamp,
        actor,
      });
      summary.added++;
      summary.unidentified++;
      continue;
    }

    if (matches.length > 1) {
      readOrder++;
      newReadings.push({
        id: generateId('rd'),
        readOrder,
        rawInput: raw,
        serial: normSerial || raw.toUpperCase(),
        foundLocation: input.foundLocation.trim() || initialSession.departmentOrLocation,
        result: 'AMBIGUO',
        isDuplicate: false,
        observations: input.observations.trim() || `Carga masiva: múltiples coincidencias (${matches.length}).`,
        timestamp: actor.timestamp,
        actor,
      });
      summary.added++;
      summary.ambiguous++;
      continue;
    }

    const asset = matches[0];
    if (seenAssetIds.has(asset.id)) {
      summary.duplicatesSkipped++;
      continue;
    }
    seenAssetIds.add(asset.id);
    readOrder++;

    const expectedSnap = initialSession.expectedAssets.find((e) => e.assetId === asset.id);
    const expectedLoc = expectedSnap?.expectedLocation || asset.assignedUser?.department || asset.location || 'Bodega IT';
    const foundLoc = input.foundLocation.trim() || expectedLoc;
    const isDifferentLocation =
      normalizeText(foundLoc) !== '' &&
      normalizeText(expectedLoc) !== '' &&
      normalizeText(foundLoc) !== normalizeText(expectedLoc);

    if (!expectedSet.has(asset.id)) {
      summary.outOfScope++;
    } else {
      summary.found++;
    }

    newReadings.push({
      id: generateId('rd'),
      readOrder,
      rawInput: raw,
      matchedAssetId: asset.id,
      serial: asset.serial,
      consecutiveNumber: asset.consecutiveNumber,
      brand: asset.brand,
      exactModel: asset.exactModel,
      expectedLocation: expectedLoc,
      foundLocation: foundLoc,
      inventoryStatus: asset.primaryStatus,
      result: isDifferentLocation ? 'UBICACION_DIFERENTE' : 'ENCONTRADO',
      isDuplicate: false,
      observations: input.observations.trim() || 'Carga masiva',
      timestamp: actor.timestamp,
      actor,
    });
    summary.added++;
  }

  const updated: PhysicalCountSession = {
    ...initialSession,
    readings: [...newReadings.reverse(), ...initialSession.readings],
    updatedAt: actor.timestamp,
  };

  await dbPut('physicalCounts', updated);
  return { session: updated, summary };
}

export async function updateCountSessionStatus(
  sessionId: string,
  status: PhysicalCountSessionStatus
): Promise<PhysicalCountSession> {
  const session = await dbGetById<PhysicalCountSession>('physicalCounts', sessionId);
  if (!session) throw new Error('Sesión no encontrada.');
  const actor = getCurrentActorSignature();
  const updated: PhysicalCountSession = {
    ...session,
    status,
    finishedAt: status === 'FINALIZADA' ? actor.timestamp : session.finishedAt,
    updatedAt: actor.timestamp,
  };
  await dbPut('physicalCounts', updated);
  return updated;
}

/**
 * Generates a Physical Audit comparison record from a Physical Count session.
 * Never auto-marks missing equipment as lost!
 */
export async function generateAuditFromCountSession(
  sessionId: string
): Promise<PhysicalAuditRecord> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('Solo IT o Super Admin pueden generar auditorías físicas.');
  }

  const session = await dbGetById<PhysicalCountSession>('physicalCounts', sessionId);
  if (!session) throw new Error('Sesión de conteo no encontrada.');

  const uniqueReadings = session.readings.filter((r) => !r.isDuplicate);
  const foundAssetIds = new Set(
    uniqueReadings.filter((r) => r.matchedAssetId).map((r) => r.matchedAssetId!)
  );

  const items: AuditDiscrepancyItem[] = [];

  // Compare expected scope
  for (const exp of session.expectedAssets) {
    const reading = uniqueReadings.find((r) => r.matchedAssetId === exp.assetId);
    if (!reading) {
      items.push({
        id: generateId('ai'),
        assetId: exp.assetId,
        serial: exp.serial,
        consecutiveNumber: exp.consecutiveNumber,
        brand: exp.brand,
        exactModel: exp.exactModel,
        expectedLocation: exp.expectedLocation,
        foundLocation: 'No localizado en conteo',
        classification: 'NO_ENCONTRADO',
        resolved: false,
      });
    } else if (reading.result === 'UBICACION_DIFERENTE') {
      items.push({
        id: generateId('ai'),
        assetId: exp.assetId,
        serial: exp.serial,
        consecutiveNumber: exp.consecutiveNumber,
        brand: exp.brand,
        exactModel: exp.exactModel,
        expectedLocation: exp.expectedLocation,
        foundLocation: reading.foundLocation,
        classification: 'UBICACION_DIFERENTE',
        resolved: false,
      });
    } else {
      items.push({
        id: generateId('ai'),
        assetId: exp.assetId,
        serial: exp.serial,
        consecutiveNumber: exp.consecutiveNumber,
        brand: exp.brand,
        exactModel: exp.exactModel,
        expectedLocation: exp.expectedLocation,
        foundLocation: reading.foundLocation,
        classification: 'COINCIDENCIA',
        resolved: true,
      });
    }
  }

  // Found readings outside expected scope or unidentified
  for (const r of uniqueReadings) {
    if (!r.matchedAssetId) {
      items.push({
        id: generateId('ai'),
        serial: r.serial,
        expectedLocation: 'Fuera de inventario',
        foundLocation: r.foundLocation,
        classification: 'NO_REGISTRADO',
        resolved: false,
      });
    } else if (!session.expectedAssets.some((e) => e.assetId === r.matchedAssetId)) {
      if (foundAssetIds.has(r.matchedAssetId)) {
        items.push({
          id: generateId('ai'),
          assetId: r.matchedAssetId,
          serial: r.serial,
          consecutiveNumber: r.consecutiveNumber,
          brand: r.brand,
          exactModel: r.exactModel,
          expectedLocation: r.expectedLocation || 'Otro alcance',
          foundLocation: r.foundLocation,
          classification: 'NO_REGISTRADO',
          resolved: false,
        });
      }
    }
  }

  const existingAudits = await listPhysicalAudits();
  const actor = getCurrentActorSignature();

  const audit: PhysicalAuditRecord = {
    id: generateId('aud'),
    auditCode: `AUD-${String(existingAudits.length + 1).padStart(4, '0')}`,
    sessionId: session.id,
    sessionCode: session.sessionCode,
    sessionName: session.name,
    departmentOrLocation: session.departmentOrLocation,
    scopeDescription: `${session.scopeType}: ${session.scopeValue || 'Todo el inventario'}`,
    startedAt: session.startedAt,
    finishedAt: session.finishedAt || actor.timestamp,
    responsible: actor,
    status: 'ABIERTA',
    items,
    generalObservations: session.observations,
    createdAt: actor.timestamp,
    updatedAt: actor.timestamp,
  };

  await dbRunTransaction(['physicalAudits', 'physicalCounts', 'history'], (stores) => {
    stores.physicalAudits.put(audit);
    stores.physicalCounts.put({
      ...session,
      status: 'FINALIZADA',
      finishedAt: session.finishedAt || actor.timestamp,
      updatedAt: actor.timestamp,
    });
    stores.history.put({
      id: generateId('evt'),
      assetId: '__SYSTEM__',
      eventType: 'ALTA',
      description: `Auditoría física ${audit.auditCode} generada desde sesión ${session.sessionCode}.`,
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: actor.timestamp,
      isSilentEdit: false,
    } satisfies InventoryHistoryEvent);
  });

  return audit;
}

export async function resolveAuditDiscrepancy(input: {
  auditId: string;
  itemId: string;
  action: NonNullable<AuditDiscrepancyItem['resolutionAction']>;
  notes: string;
}): Promise<PhysicalAuditRecord> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('Solo IT o Super Admin pueden resolver diferencias de auditoría.');
  }
  const audit = await dbGetById<PhysicalAuditRecord>('physicalAudits', input.auditId);
  if (!audit) throw new Error('Auditoría no encontrada.');

  const actor = getCurrentActorSignature();
  let updatedAssetToSave: LaptopAsset | null = null;

  const updatedItems = await Promise.all(
    audit.items.map(async (item) => {
      if (item.id !== input.itemId) return item;
      if (input.action === 'CORREGIR_UBICACION' && item.assetId) {
        const asset = await dbGetById<LaptopAsset>('assets', item.assetId);
        if (asset) {
          updatedAssetToSave = {
            ...asset,
            location: item.foundLocation,
            updatedAt: actor.timestamp,
          };
        }
      }
      return {
        ...item,
        resolved: input.action !== 'MANTENER_PENDIENTE',
        resolutionAction: input.action,
        resolutionNotes: input.notes.trim(),
        resolvedBy: actor,
        resolvedAt: actor.timestamp,
      };
    })
  );

  const updatedAudit: PhysicalAuditRecord = {
    ...audit,
    items: updatedItems,
    updatedAt: actor.timestamp,
  };

  await dbRunTransaction(
    updatedAssetToSave ? ['physicalAudits', 'assets', 'history'] : ['physicalAudits', 'history'],
    (stores) => {
      stores.physicalAudits.put(updatedAudit);
      if (updatedAssetToSave) {
        stores.assets.put(updatedAssetToSave);
      }
      stores.history.put({
        id: generateId('evt'),
        assetId: updatedAssetToSave?.id || '__SYSTEM__',
        assetSerial: updatedAssetToSave?.serial,
        assetConsecutive: updatedAssetToSave?.consecutiveNumber,
        eventType: 'ALTA',
        description: `Diferencia resuelta en auditoría ${audit.auditCode}: acción ${input.action}. ${input.notes.trim()}`,
        actorId: actor.id,
        actorUsername: actor.username,
        actorFullName: actor.fullName,
        actorRole: actor.role,
        timestamp: actor.timestamp,
        isSilentEdit: false,
      } satisfies InventoryHistoryEvent);
    }
  );

  return updatedAudit;
}

export async function closePhysicalAudit(auditId: string, observations: string): Promise<PhysicalAuditRecord> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('Solo IT o Super Admin pueden cerrar auditorías.');
  }
  const audit = await dbGetById<PhysicalAuditRecord>('physicalAudits', auditId);
  if (!audit) throw new Error('Auditoría no encontrada.');

  const actor = getCurrentActorSignature();
  const updated: PhysicalAuditRecord = {
    ...audit,
    status: 'CERRADA',
    generalObservations: observations.trim() || audit.generalObservations,
    closedBy: actor,
    closedAt: actor.timestamp,
    updatedAt: actor.timestamp,
  };

  await dbPut('physicalAudits', updated);
  return updated;
}

// Re-export type guard helper for external consumers
export type { PrimaryStatus };
