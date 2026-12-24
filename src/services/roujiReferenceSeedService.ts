import type {
  ActorSignature,
  InventoryHistoryEvent,
  LaptopAsset,
  LoanRecord,
  WarrantyRecord,
} from '../types';
import type { TeleworkHistoryRecord } from '../types/extended';
import { getNicaraguaTimestamp } from './clockService';
import {
  dbGetAll,
  dbGetMeta,
  dbRunTransaction,
  dbSetMeta,
} from './db/indexedDbRepository';
import { normalizeSerial } from './validationService';

export const ROUJI_REF_META_KEY = 'rouji_real_ref_v1_state';
export const ROUJI_REF_REPORT_META_KEY = 'rouji_real_ref_v1_report';

export type RoujiRefSeedState = 'seeded';

export interface RoujiRefMatchedItem {
  consecutiveNumber: number;
  serial: string;
  reason: 'SERIAL_EXISTS' | 'CONSECUTIVE_EXISTS';
  existingConsecutive?: number;
  existingSerial?: string;
}

export interface RoujiRefSeedReport {
  insertedConsecutives: number[];
  insertedSerials: string[];
  matched: RoujiRefMatchedItem[];
  executedAt: string;
}

function buildReferenceActor(timestamp: string): ActorSignature {
  return {
    id: 'system_rouji_ref',
    username: 'referencia_rouji',
    fullName: 'Registro de referencia Rouji',
    role: 'SUPER_ADMIN',
    timestamp,
    timezone: 'America/Managua',
  };
}

function buildRoujiReferencePayload(now: string): {
  assets: LaptopAsset[];
  loans: LoanRecord[];
  warranties: WarrantyRecord[];
  teleworkHistory: TeleworkHistoryRecord[];
  history: InventoryHistoryEvent[];
} {
  const actor = buildReferenceActor(now);

  const baseCommon = {
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    deletedBy: null,
    deletionReason: null,
    referenceSource: 'ROUJI_REAL_REF' as const,
    purchaseDate: '',
    price: '',
    ipAddress: '',
    location: '',
    roujiComment: '',
    internalNotes: '',
  };

  const assets: LaptopAsset[] = [
    // 1. Consecutivo 44 - PF4DW3M1 - ASIGNADO
    {
      ...baseCommon,
      id: 'rouji_ref_044',
      consecutiveNumber: 44,
      serial: 'PF4DW3M1',
      brand: 'LENOVO',
      exactModel: '82V6',
      technicalDescription: 'Intel(R) Celeron(R) N4020 CPU @ 1.10GHz',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Andy Jhair White Muller',
        cedula: '',
        department: '',
        assignedAt: '',
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: true,
    },
    // 2. Consecutivo 431 - 9POL932 - ASIGNADO
    {
      ...baseCommon,
      id: 'rouji_ref_431',
      consecutiveNumber: 431,
      serial: '9POL932',
      brand: 'Dell',
      exactModel: 'Latitude 3340',
      technicalDescription: 'Compra del mes de Octubre 2026. Intel(R) Core(TM) i3-4005U CPU @ 1.70GHz',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Katherine Gabriela Castillo Lopez',
        cedula: '',
        department: '',
        assignedAt: '',
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: true,
    },
    // 3. Consecutivo 506 - DQ440N2 - ASIGNADO
    {
      ...baseCommon,
      id: 'rouji_ref_506',
      consecutiveNumber: 506,
      serial: 'DQ440N2',
      brand: 'Dell',
      exactModel: 'Latitude 5580',
      technicalDescription: 'COMPRA DE NOVIEMBRE 2026. Intel(R) Core(TM) i5-6300U CPU @ 2.40GHz',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'William Steven Masis Padilla',
        cedula: '',
        department: '',
        assignedAt: '',
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: true,
    },
    // 4. Consecutivo 35 - PF4GZBAY - DISPONIBLE
    {
      ...baseCommon,
      id: 'rouji_ref_035',
      consecutiveNumber: 35,
      serial: 'PF4GZBAY',
      brand: 'LENOVO',
      exactModel: '82V6',
      technicalDescription: 'Intel(R) Celeron(R) N4020 CPU @ 1.10GHz',
      primaryStatus: 'DISPONIBLE',
      assignedUser: null,
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
    },
    // 5. Consecutivo 362 - FNBKWD2 - MANTENIMIENTO_INTERIOR (Case D: no invented diagnosis/reason)
    {
      ...baseCommon,
      id: 'rouji_ref_362',
      consecutiveNumber: 362,
      serial: 'FNBKWD2',
      brand: 'Dell',
      exactModel: 'Latitude 5580',
      technicalDescription: 'COMPRA DE 28 MAYO 26. Intel(R) Core(TM) i5-7300U CPU @ 2.60GHz',
      primaryStatus: 'MANTENIMIENTO_INTERIOR',
      assignedUser: null,
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
    },
    // 6. Consecutivo 501 - 1VV20N2 - ASIGNADO
    {
      ...baseCommon,
      id: 'rouji_ref_501',
      consecutiveNumber: 501,
      serial: '1VV20N2',
      brand: 'Dell',
      exactModel: 'Latitude 5580',
      technicalDescription: 'Intel(R) Core(TM) i5-6300U CPU @ 2.40GHz. COMPRA DE NOVIEMBRE 2026.',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Orlando Enrique Berroteran Torres',
        cedula: '',
        department: '',
        assignedAt: '',
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: true,
    },
    // 7. Consecutivo 430 - 3QJHC82 - ASIGNADO
    {
      ...baseCommon,
      id: 'rouji_ref_430',
      consecutiveNumber: 430,
      serial: '3QJHC82',
      brand: 'Dell',
      exactModel: 'Latitude 3350',
      technicalDescription: 'Compra del mes de Octubre 2026. Intel(R) Core(TM) i5-5200U CPU @ 2.20GHz.',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Rudy Enmanuel Lopez Munguia',
        cedula: '',
        department: '',
        assignedAt: '',
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: true,
    },
    // 8. Consecutivo 395 - 5QL92Z2 - DISPONIBLE + GARANTIA (Case A)
    {
      ...baseCommon,
      id: 'rouji_ref_395',
      consecutiveNumber: 395,
      serial: '5QL92Z2',
      brand: 'DELL',
      exactModel: 'LATITUDE 5500',
      technicalDescription: 'COMPRA DE OCTUBRE 2026. INTEL CORE I5-8.',
      primaryStatus: 'DISPONIBLE',
      assignedUser: null,
      isLoaned: false,
      loanDetails: null,
      isWarranty: true,
      warrantyDetails: {
        activeWarrantyId: 'rouji_war_395',
        provider: '',
        reason: '',
        sentAt: '',
        notes: 'Datos de proveedor, referencia y fechas pendientes de completar.',
      },
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
    },
    // 9. Consecutivo 404 - 42Z92Z2 - DISPONIBLE + PRESTAMO + TELETRABAJO (date-only, no invented hours)
    {
      ...baseCommon,
      id: 'rouji_ref_404',
      consecutiveNumber: 404,
      serial: '42Z92Z2',
      brand: 'DELL',
      exactModel: 'LATITUDE 5500',
      technicalDescription: 'COMPRA DE OCTUBRE 2026. INTEL CORE I5-8.',
      primaryStatus: 'DISPONIBLE',
      assignedUser: null,
      isLoaned: true,
      loanDetails: {
        activeLoanId: 'rouji_loan_404',
        borrowerName: 'Oswaldo Amauris Terrero Rojas',
        borrowerCedula: '',
        borrowerDepartment: '',
        loanDate: '2026-12-01',
        expectedReturnDate: '2026-12-31',
        notes: 'Hora exacta, cédula y departamento pendientes de completar.',
      },
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: {
        isActive: true,
        authorizationType: 'ESTANDAR',
        isIndefinite: false,
        authorizedBy: '',
        authorizationReference: '',
        employeeId: '',
        department: '',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        timePending: true,
        notes: 'Hora exacta, referencia de autorización, cédula y departamento pendientes de completar.',
        createdAt: now,
        updatedAt: now,
      },
      missingPhotoAlert: false,
    },
    // 10. Consecutivo 401 - 7NL92Z2 - ASIGNADO + TELETRABAJO (date-only, no invented hours)
    {
      ...baseCommon,
      id: 'rouji_ref_401',
      consecutiveNumber: 401,
      serial: '7NL92Z2',
      brand: 'DELL',
      exactModel: 'LATITUDE 5500',
      technicalDescription: 'COMPRA DE OCTUBRE 2026. INTEL CORE I5-8.',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Celina Lisseth Ruiz Gonzalez',
        cedula: '',
        department: '',
        assignedAt: '',
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: {
        isActive: true,
        authorizationType: 'ESTANDAR',
        isIndefinite: false,
        authorizedBy: '',
        authorizationReference: '',
        employeeId: '',
        department: '',
        startDate: '2026-12-24',
        endDate: '2027-01-20',
        timePending: true,
        notes: 'Hora exacta, referencia de autorización, cédula y departamento pendientes de completar.',
        createdAt: now,
        updatedAt: now,
      },
      missingPhotoAlert: true,
    },
  ];

  const loans: LoanRecord[] = [
    {
      id: 'rouji_loan_404',
      assetId: 'rouji_ref_404',
      assetSerial: '42Z92Z2',
      assetConsecutive: 404,
      assetModel: 'LATITUDE 5500',
      borrowerName: 'Oswaldo Amauris Terrero Rojas',
      borrowerCedula: '',
      borrowerDepartment: '',
      isExternal: false,
      reason: 'Préstamo registrado desde referencia Rouji (motivo detallado pendiente).',
      accessories: '',
      physicalConditionOnLoan: '',
      loanDate: '2026-12-01',
      expectedReturnDate: '2026-12-31',
      deliveredBy: actor,
      notes: 'Hora exacta, cédula y departamento pendientes de completar.',
      status: 'ACTIVO',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const warranties: WarrantyRecord[] = [
    {
      id: 'rouji_war_395',
      assetId: 'rouji_ref_395',
      assetSerial: '5QL92Z2',
      assetConsecutive: 395,
      brand: 'DELL',
      exactModel: 'LATITUDE 5500',
      provider: '',
      manufacturer: 'DELL',
      purchaseDate: '',
      startDate: '',
      expirationDate: '',
      invoiceNumber: '',
      purchaseOrderNumber: '',
      coverageType: 'OTRA',
      conditions: '',
      providerContact: '',
      providerPhone: '',
      providerEmail: '',
      observations: 'Indicador de garantía activo según referencia Rouji. Proveedor, referencia y fechas pendientes.',
      processStatus: 'ACTIVA',
      claims: [],
      attachments: [],
      createdBy: actor,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const teleworkHistory: TeleworkHistoryRecord[] = [
    {
      id: 'rouji_tw_404',
      assetId: 'rouji_ref_404',
      assetSerial: '42Z92Z2',
      assetConsecutive: 404,
      authorizationType: 'ESTANDAR',
      isIndefinite: false,
      action: 'ACTIVACION',
      employeeName: 'Oswaldo Amauris Terrero Rojas',
      employeeCedula: '',
      department: '',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      authorizationReference: '',
      reason: 'Autorización de teletrabajo según referencia Rouji (con préstamo activo).',
      observations: 'Hora exacta, referencia de autorización, cédula y departamento pendientes de completar.',
      actor,
      timestamp: now,
    },
    {
      id: 'rouji_tw_401',
      assetId: 'rouji_ref_401',
      assetSerial: '7NL92Z2',
      assetConsecutive: 401,
      authorizationType: 'ESTANDAR',
      isIndefinite: false,
      action: 'ACTIVACION',
      employeeName: 'Celina Lisseth Ruiz Gonzalez',
      employeeCedula: '',
      department: '',
      startDate: '2026-12-24',
      endDate: '2027-01-20',
      authorizationReference: '',
      reason: 'Autorización de teletrabajo según referencia Rouji.',
      observations: 'Hora exacta, referencia de autorización, cédula y departamento pendientes de completar.',
      actor,
      timestamp: now,
    },
  ];

  const history: InventoryHistoryEvent[] = [
    ...assets.map((a) => ({
      id: `rouji_evt_alta_${a.consecutiveNumber}`,
      assetId: a.id,
      assetSerial: a.serial,
      assetConsecutive: a.consecutiveNumber,
      eventType: 'ALTA' as const,
      description: `Incorporación de referencia real Rouji #${a.consecutiveNumber} (${a.serial}) — ${a.brand} ${a.exactModel}. Estado: ${a.primaryStatus}.`,
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: now,
      isSilentEdit: false,
      metadata: { source: 'ROUJI_REAL_REF' },
    })),
    {
      id: 'rouji_evt_mnt_362',
      assetId: 'rouji_ref_362',
      assetSerial: 'FNBKWD2',
      assetConsecutive: 362,
      eventType: 'MANTENIMIENTO',
      description: 'Equipo en estado MANTENIMIENTO_INTERIOR según referencia Rouji. Motivo de ingreso y diagnóstico pendientes de registrar.',
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: now,
      isSilentEdit: false,
      metadata: { source: 'ROUJI_REAL_REF', pendingReason: true },
    },
    {
      id: 'rouji_evt_war_395',
      assetId: 'rouji_ref_395',
      assetSerial: '5QL92Z2',
      assetConsecutive: 395,
      eventType: 'GARANTIA',
      description: 'Indicador de garantía activo según referencia Rouji. Estado principal conservado en DISPONIBLE. Datos de proveedor/referencia/fechas pendientes.',
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: now,
      isSilentEdit: false,
      metadata: { source: 'ROUJI_REAL_REF', warrantyId: 'rouji_war_395' },
    },
    {
      id: 'rouji_evt_loan_404',
      assetId: 'rouji_ref_404',
      assetSerial: '42Z92Z2',
      assetConsecutive: 404,
      eventType: 'PRESTAMO',
      description: 'Préstamo activo a Oswaldo Amauris Terrero Rojas (2026-12-01 a 2026-12-31, hora exacta pendiente). Estado principal conservado en DISPONIBLE.',
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: now,
      isSilentEdit: false,
      metadata: { source: 'ROUJI_REAL_REF', loanId: 'rouji_loan_404' },
    },
    {
      id: 'rouji_evt_tw_404',
      assetId: 'rouji_ref_404',
      assetSerial: '42Z92Z2',
      assetConsecutive: 404,
      eventType: 'TELETRABAJO',
      description: 'Teletrabajo activo para Oswaldo Amauris Terrero Rojas (2026-12-01 a 2026-12-31, hora exacta y referencia pendientes).',
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: now,
      isSilentEdit: false,
      metadata: { source: 'ROUJI_REAL_REF', teleworkRecordId: 'rouji_tw_404' },
    },
    {
      id: 'rouji_evt_tw_401',
      assetId: 'rouji_ref_401',
      assetSerial: '7NL92Z2',
      assetConsecutive: 401,
      eventType: 'TELETRABAJO',
      description: 'Teletrabajo activo para Celina Lisseth Ruiz Gonzalez (2026-12-24 a 2027-01-20, hora exacta y referencia pendientes).',
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: now,
      isSilentEdit: false,
      metadata: { source: 'ROUJI_REAL_REF', teleworkRecordId: 'rouji_tw_401' },
    },
  ];

  return { assets, loans, warranties, teleworkHistory, history };
}

export async function insertRoujiReferenceRecords(options?: {
  onlyIfMissingMeta?: boolean;
}): Promise<RoujiRefSeedReport | null> {
  if (options?.onlyIfMissingMeta) {
    const state = await dbGetMeta<RoujiRefSeedState>(ROUJI_REF_META_KEY);
    if (state === 'seeded') {
      return (await dbGetMeta<RoujiRefSeedReport>(ROUJI_REF_REPORT_META_KEY)) || null;
    }
  }

  const existingAssets = await dbGetAll<LaptopAsset>('assets');
  const bySerial = new Map<string, LaptopAsset>();
  const byConsecutive = new Map<number, LaptopAsset>();
  const byId = new Set<string>();

  for (const existing of existingAssets) {
    byId.add(existing.id);
    const norm = normalizeSerial(existing.serial);
    if (norm && !bySerial.has(norm)) bySerial.set(norm, existing);
    if (typeof existing.consecutiveNumber === 'number' && !byConsecutive.has(existing.consecutiveNumber)) {
      byConsecutive.set(existing.consecutiveNumber, existing);
    }
  }

  const now = getNicaraguaTimestamp();
  const payload = buildRoujiReferencePayload(now);

  const assetsToAdd: LaptopAsset[] = [];
  const matched: RoujiRefMatchedItem[] = [];

  for (const candidate of payload.assets) {
    const norm = normalizeSerial(candidate.serial);
    const existingSerialMatch = bySerial.get(norm);
    const existingConsecMatch = byConsecutive.get(candidate.consecutiveNumber);

    if (byId.has(candidate.id) || existingSerialMatch) {
      matched.push({
        consecutiveNumber: candidate.consecutiveNumber,
        serial: candidate.serial,
        reason: 'SERIAL_EXISTS',
        existingConsecutive: existingSerialMatch?.consecutiveNumber,
        existingSerial: existingSerialMatch?.serial,
      });
      continue;
    }

    if (existingConsecMatch) {
      matched.push({
        consecutiveNumber: candidate.consecutiveNumber,
        serial: candidate.serial,
        reason: 'CONSECUTIVE_EXISTS',
        existingConsecutive: existingConsecMatch.consecutiveNumber,
        existingSerial: existingConsecMatch.serial,
      });
      continue;
    }

    assetsToAdd.push(candidate);
  }

  const addedIds = new Set(assetsToAdd.map((a) => a.id));

  if (assetsToAdd.length > 0) {
    await dbRunTransaction(
      ['assets', 'loans', 'warranties', 'teleworkHistory', 'history'],
      (stores) => {
        for (const a of assetsToAdd) stores.assets.put(a);
        for (const l of payload.loans) {
          if (addedIds.has(l.assetId)) stores.loans.put(l);
        }
        for (const w of payload.warranties) {
          if (addedIds.has(w.assetId)) stores.warranties.put(w);
        }
        for (const tw of payload.teleworkHistory) {
          if (addedIds.has(tw.assetId)) stores.teleworkHistory.put(tw);
        }
        for (const evt of payload.history) {
          if (addedIds.has(evt.assetId)) stores.history.put(evt);
        }
      }
    );
  }

  const report: RoujiRefSeedReport = {
    insertedConsecutives: assetsToAdd.map((a) => a.consecutiveNumber),
    insertedSerials: assetsToAdd.map((a) => a.serial),
    matched,
    executedAt: now,
  };

  await dbSetMeta<RoujiRefSeedState>(ROUJI_REF_META_KEY, 'seeded');
  await dbSetMeta<RoujiRefSeedReport>(ROUJI_REF_REPORT_META_KEY, report);

  return report;
}
