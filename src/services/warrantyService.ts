import type {
  InventoryHistoryEvent,
  LaptopAsset,
  WarrantyAttachment,
  WarrantyClaim,
  WarrantyCoverageType,
  WarrantyProcessStatus,
  WarrantyRecord,
} from '../types';
import { canManageInventory, getCurrentActorSignature } from './authService';
import { getDaysFromTodayNicaragua } from './clockService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbRunTransaction } from './db/indexedDbRepository';
import { saveDocumentFile } from './fileService';

export async function listWarranties(): Promise<WarrantyRecord[]> {
  const all = await dbGetAll<WarrantyRecord>('warranties');
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getWarrantyAlertLevel(
  warranty: WarrantyRecord
): 'VENCIDA' | '15_DIAS' | '30_DIAS' | '60_DIAS' | '90_DIAS' | 'VIGENTE' {
  if (!warranty.expirationDate) return 'VIGENTE';
  const days = getDaysFromTodayNicaragua(warranty.expirationDate);
  if (days < 0) return 'VENCIDA';
  if (days <= 15) return '15_DIAS';
  if (days <= 30) return '30_DIAS';
  if (days <= 60) return '60_DIAS';
  if (days <= 90) return '90_DIAS';
  return 'VIGENTE';
}

export async function createWarranty(input: {
  assetId: string;
  provider: string;
  manufacturer: string;
  purchaseDate: string;
  startDate: string;
  expirationDate: string;
  durationMonths?: number;
  invoiceNumber: string;
  purchaseOrderNumber: string;
  coverageType: WarrantyCoverageType;
  conditions: string;
  providerContact: string;
  providerPhone: string;
  providerEmail: string;
  observations: string;
  initialStatus?: WarrantyProcessStatus;
}): Promise<WarrantyRecord> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para registrar garantías.');
  }
  if (!input.provider.trim()) throw new Error('El proveedor es obligatorio.');
  if (input.startDate && input.expirationDate && input.expirationDate < input.startDate) {
    throw new Error('La fecha de vencimiento no puede ser anterior al inicio de garantía.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');

  const actor = getCurrentActorSignature();
  const status: WarrantyProcessStatus = input.initialStatus || 'ACTIVA';

  const record: WarrantyRecord = {
    id: generateId('war'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    brand: asset.brand,
    exactModel: asset.exactModel,
    provider: input.provider.trim(),
    manufacturer: input.manufacturer.trim() || asset.brand,
    purchaseDate: input.purchaseDate.trim(),
    startDate: input.startDate.trim(),
    expirationDate: input.expirationDate.trim(),
    durationMonths: input.durationMonths,
    invoiceNumber: input.invoiceNumber.trim(),
    purchaseOrderNumber: input.purchaseOrderNumber.trim(),
    coverageType: input.coverageType,
    conditions: input.conditions.trim(),
    providerContact: input.providerContact.trim(),
    providerPhone: input.providerPhone.trim(),
    providerEmail: input.providerEmail.trim(),
    observations: input.observations.trim(),
    processStatus: status,
    claims: [],
    attachments: [],
    createdBy: actor,
    createdAt: actor.timestamp,
    updatedAt: actor.timestamp,
  };

  const shouldFlagAsset = !['VENCIDA', 'CERRADA'].includes(status);
  const updatedAsset: LaptopAsset = {
    ...asset,
    isWarranty: shouldFlagAsset ? true : asset.isWarranty,
    warrantyDetails: shouldFlagAsset
      ? {
          activeWarrantyId: record.id,
          provider: record.provider,
          reason: record.coverageType,
          notes: record.observations,
        }
      : asset.warrantyDetails,
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'GARANTIA',
    description: `Garantía registrada con ${record.provider} (${record.coverageType}). Vigencia: ${record.startDate || '—'} a ${record.expirationDate || '—'}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { warrantyId: record.id, provider: record.provider, expirationDate: record.expirationDate },
  };

  await dbRunTransaction(['warranties', 'assets', 'history'], (stores) => {
    stores.warranties.put(record);
    stores.assets.put(updatedAsset);
    stores.history.put(evt);
  });

  return record;
}

export async function addWarrantyClaim(input: {
  warrantyId: string;
  failureDescription: string;
  initialDiagnosis: string;
  providerContacted: string;
  caseNumber: string;
  sentDate?: string;
  estimatedResponseDate?: string;
  observations: string;
  nextStatus: WarrantyProcessStatus;
}): Promise<WarrantyRecord> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para registrar reclamaciones de garantía.');
  }
  if (!input.failureDescription.trim()) {
    throw new Error('Describa la falla para abrir la reclamación.');
  }

  const warranty = await dbGetById<WarrantyRecord>('warranties', input.warrantyId);
  if (!warranty) throw new Error('Expediente de garantía no encontrado.');
  const asset = await dbGetById<LaptopAsset>('assets', warranty.assetId);
  if (!asset) throw new Error('Equipo vinculado no encontrado.');

  const actor = getCurrentActorSignature();
  const claim: WarrantyClaim = {
    id: generateId('clm'),
    claimDate: actor.timestamp,
    failureDescription: input.failureDescription.trim(),
    initialDiagnosis: input.initialDiagnosis.trim(),
    providerContacted: input.providerContacted.trim() || warranty.provider,
    caseNumber: input.caseNumber.trim(),
    responsibleActor: actor,
    sentDate: input.sentDate?.trim(),
    estimatedResponseDate: input.estimatedResponseDate?.trim(),
    observations: input.observations.trim(),
    status: input.nextStatus,
    history: [
      {
        timestamp: actor.timestamp,
        actorName: actor.fullName,
        status: input.nextStatus,
        note: `Reclamación creada. Caso: ${input.caseNumber || 'Pendiente'}.`,
      },
    ],
  };

  const updatedWarranty: WarrantyRecord = {
    ...warranty,
    processStatus: input.nextStatus,
    claims: [claim, ...warranty.claims],
    updatedAt: actor.timestamp,
  };

  const updatedAsset: LaptopAsset = {
    ...asset,
    isWarranty: !['CERRADA', 'VENCIDA'].includes(input.nextStatus),
    warrantyDetails: {
      activeWarrantyId: warranty.id,
      provider: warranty.provider,
      reason: claim.failureDescription,
      sentAt: claim.sentDate,
      notes: `Caso: ${claim.caseNumber || 'N/A'}`,
    },
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'GARANTIA',
    description: `Reclamación de garantía abierta (${claim.caseNumber || 'sin # caso'}) con ${claim.providerContacted}. Estado: ${input.nextStatus}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { warrantyId: warranty.id, claimId: claim.id, status: input.nextStatus },
  };

  await dbRunTransaction(['warranties', 'assets', 'history'], (stores) => {
    stores.warranties.put(updatedWarranty);
    stores.assets.put(updatedAsset);
    stores.history.put(evt);
  });

  return updatedWarranty;
}

export async function updateWarrantyStatus(input: {
  warrantyId: string;
  newStatus: WarrantyProcessStatus;
  note: string;
}): Promise<WarrantyRecord> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para actualizar el estado de garantía.');
  }

  const warranty = await dbGetById<WarrantyRecord>('warranties', input.warrantyId);
  if (!warranty) throw new Error('Garantía no encontrada.');
  const asset = await dbGetById<LaptopAsset>('assets', warranty.assetId);
  if (!asset) throw new Error('Equipo no encontrado.');

  const actor = getCurrentActorSignature();
  const updatedClaims = warranty.claims.map((c, idx) =>
    idx === 0
      ? {
          ...c,
          status: input.newStatus,
          resolvedDate: ['DEVUELTA', 'CERRADA'].includes(input.newStatus) ? actor.timestamp : c.resolvedDate,
          history: [
            {
              timestamp: actor.timestamp,
              actorName: actor.fullName,
              status: input.newStatus,
              note: input.note.trim() || `Estado actualizado a ${input.newStatus}`,
            },
            ...c.history,
          ],
        }
      : c
  );

  const updatedWarranty: WarrantyRecord = {
    ...warranty,
    processStatus: input.newStatus,
    claims: updatedClaims,
    updatedAt: actor.timestamp,
  };

  const keepFlag = !['CERRADA', 'VENCIDA', 'DEVUELTA'].includes(input.newStatus);
  const updatedAsset: LaptopAsset = {
    ...asset,
    isWarranty: keepFlag,
    warrantyDetails: keepFlag
      ? {
          activeWarrantyId: warranty.id,
          provider: warranty.provider,
          notes: input.note.trim(),
        }
      : {
          activeWarrantyId: warranty.id,
          provider: warranty.provider,
          returnedAt: actor.timestamp,
          notes: input.note.trim(),
        },
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'GARANTIA',
    description: `Estado de garantía (${warranty.provider}) cambiado a ${input.newStatus}. ${input.note.trim()}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { warrantyId: warranty.id, newStatus: input.newStatus },
  };

  await dbRunTransaction(['warranties', 'assets', 'history'], (stores) => {
    stores.warranties.put(updatedWarranty);
    stores.assets.put(updatedAsset);
    stores.history.put(evt);
  });

  return updatedWarranty;
}

export async function attachWarrantyDocument(
  warrantyId: string,
  file: File
): Promise<WarrantyRecord> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para adjuntar documentos.');
  }
  const warranty = await dbGetById<WarrantyRecord>('warranties', warrantyId);
  if (!warranty) throw new Error('Garantía no encontrada.');

  const actor = getCurrentActorSignature();
  const saved = await saveDocumentFile(file, actor.fullName);

  const attachment: WarrantyAttachment = {
    id: generateId('att'),
    fileId: saved.id,
    fileName: saved.fileName,
    mimeType: saved.mimeType,
    size: saved.size,
    uploadedAt: saved.uploadedAt,
    uploadedBy: actor.fullName,
  };

  const updated: WarrantyRecord = {
    ...warranty,
    attachments: [attachment, ...warranty.attachments],
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: warranty.assetId,
    assetSerial: warranty.assetSerial,
    assetConsecutive: warranty.assetConsecutive,
    eventType: 'GARANTIA',
    description: `Documento adjuntado localmente a garantía (${warranty.provider}): ${attachment.fileName}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
  };

  await dbRunTransaction(['warranties', 'history'], (stores) => {
    stores.warranties.put(updated);
    stores.history.put(evt);
  });

  return updated;
}

/**
 * Unified M&G Warranty intake: activates independent `isWarranty` on the titular laptop
 * (never altering primaryStatus), optionally links a DISPONIBLE backup laptop setting
 * `isLoaned` = true (keeping backup primaryStatus DISPONIBLE), cross-links both serials,
 * and records both movements in history.
 */
export async function startWarrantyWithOptionalBackup(input: {
  assetId: string;
  failureReason: string;
  provider?: string;
  caseNumber?: string;
  observations?: string;
  backupAssetId?: string;
  backupBorrowerName?: string;
  backupExpectedReturnDate?: string;
}): Promise<WarrantyRecord> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para ingresar equipos a garantía.');
  }
  if (!input.failureReason.trim()) {
    throw new Error('El motivo o falla de garantía es obligatorio.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo titular no encontrado.');

  const providerName = input.provider?.trim() || asset.warrantyDetails?.provider || 'Centro de servicio / Proveedor';
  const actor = getCurrentActorSignature();

  let backupAsset: LaptopAsset | undefined;
  if (input.backupAssetId) {
    if (input.backupAssetId === asset.id) {
      throw new Error('La laptop de respaldo debe ser diferente al equipo titular.');
    }
    backupAsset = await dbGetById<LaptopAsset>('assets', input.backupAssetId);
    if (!backupAsset || backupAsset.deletedAt) {
      throw new Error('Equipo de respaldo no encontrado.');
    }
    if (backupAsset.primaryStatus !== 'DISPONIBLE' || backupAsset.isLoaned) {
      throw new Error('El equipo de respaldo debe estar DISPONIBLE y sin préstamo activo.');
    }
  }

  const existingWarranties = await dbGetAll<WarrantyRecord>('warranties');
  let warranty = existingWarranties.find(
    (w) => w.assetId === asset.id && !['CERRADA', 'VENCIDA'].includes(w.processStatus)
  );

  if (!warranty) {
    warranty = await createWarranty({
      assetId: asset.id,
      provider: providerName,
      manufacturer: asset.brand,
      purchaseDate: asset.purchaseDate || '',
      startDate: actor.timestamp.slice(0, 10),
      expirationDate: '',
      invoiceNumber: '',
      purchaseOrderNumber: '',
      coverageType: 'PROVEEDOR',
      conditions: '',
      providerContact: '',
      providerPhone: '',
      providerEmail: '',
      observations: input.observations || '',
      initialStatus: 'ENVIADA_PROVEEDOR',
    });
  }

  warranty = await addWarrantyClaim({
    warrantyId: warranty.id,
    failureDescription: input.failureReason.trim(),
    initialDiagnosis: input.failureReason.trim(),
    providerContacted: providerName,
    caseNumber: input.caseNumber?.trim() || '',
    sentDate: actor.timestamp.slice(0, 10),
    observations: input.observations?.trim() || '',
    nextStatus: 'ENVIADA_PROVEEDOR',
  });

  if (backupAsset) {
    const { createLoan } = await import('./loanService');
    const recipient =
      input.backupBorrowerName?.trim() ||
      asset.assignedUser?.fullName ||
      'Usuario titular en garantía';
    const expectedDate =
      input.backupExpectedReturnDate?.trim() ||
      new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const loan = await createLoan({
      assetId: backupAsset.id,
      borrowerName: recipient,
      borrowerCedula: asset.assignedUser?.cedula,
      borrowerDepartment: asset.assignedUser?.department || 'IT',
      isExternal: false,
      reason: `Respaldo por garantía de ${asset.serial} (#${asset.consecutiveNumber})`,
      expectedReturnDate: expectedDate,
      accessories: 'Laptop y cargador',
      physicalConditionOnLoan: 'Funcional',
      notes: `Vinculada al caso de garantía ${input.caseNumber?.trim() || warranty.id}.`,
      warrantyId: warranty.id,
      titularSerial: asset.serial,
    });

    const freshTitular = await dbGetById<LaptopAsset>('assets', asset.id);
    if (freshTitular) {
      await dbRunTransaction(['assets', 'history'], (stores) => {
        stores.assets.put({
          ...freshTitular,
          isWarranty: true,
          warrantyDetails: {
            ...freshTitular.warrantyDetails,
            activeWarrantyId: warranty!.id,
            provider: providerName,
            reason: input.failureReason.trim(),
            backupSerial: backupAsset!.serial,
            notes: `Respaldo vinculado: #${backupAsset!.consecutiveNumber} (${backupAsset!.serial}). Loan: ${loan.id}`,
          },
          updatedAt: actor.timestamp,
        } satisfies LaptopAsset);

        stores.history.put({
          id: generateId('evt'),
          assetId: freshTitular.id,
          assetSerial: freshTitular.serial,
          assetConsecutive: freshTitular.consecutiveNumber,
          eventType: 'GARANTIA',
          description: `Respaldo vinculado por garantía: #${backupAsset!.consecutiveNumber} (${backupAsset!.serial}) entregado a ${recipient}.`,
          actorId: actor.id,
          actorUsername: actor.username,
          actorFullName: actor.fullName,
          actorRole: actor.role,
          timestamp: actor.timestamp,
          isSilentEdit: false,
          metadata: { backupSerial: backupAsset!.serial, loanId: loan.id, warrantyId: warranty!.id },
        } satisfies InventoryHistoryEvent);
      });
    }
  }

  return warranty;
}

/**
 * Finishes an active warranty process: requires diagnosis/resolution, clears `isWarranty`
 * without losing warranty history, and optionally closes the linked backup laptop loan.
 */
export async function finishWarrantyWithOptionalBackupReturn(input: {
  assetId: string;
  resolutionDiagnosis: string;
  returnBackupLoan?: boolean;
  notes?: string;
}): Promise<void> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para finalizar garantías.');
  }
  if (!input.resolutionDiagnosis.trim()) {
    throw new Error('Ingrese el diagnóstico o resolución recibida del proveedor.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');

  const actor = getCurrentActorSignature();
  const warrantyId = asset.warrantyDetails?.activeWarrantyId;

  if (warrantyId) {
    const existing = await dbGetById<WarrantyRecord>('warranties', warrantyId);
    if (existing) {
      await updateWarrantyStatus({
        warrantyId: existing.id,
        newStatus: 'CERRADA',
        note: `Resolución: ${input.resolutionDiagnosis.trim()}${input.notes?.trim() ? ` · ${input.notes.trim()}` : ''}`,
      });
    }
  } else {
    // Clear standalone flag imported without expediente while preserving history
    await dbRunTransaction(['assets', 'history'], (stores) => {
      stores.assets.put({
        ...asset,
        isWarranty: false,
        warrantyDetails: {
          ...asset.warrantyDetails,
          returnedAt: actor.timestamp,
          notes: input.resolutionDiagnosis.trim(),
        },
        updatedAt: actor.timestamp,
      } satisfies LaptopAsset);

      stores.history.put({
        id: generateId('evt'),
        assetId: asset.id,
        assetSerial: asset.serial,
        assetConsecutive: asset.consecutiveNumber,
        eventType: 'GARANTIA',
        description: `Garantía finalizada. Resolución: ${input.resolutionDiagnosis.trim()}.`,
        actorId: actor.id,
        actorUsername: actor.username,
        actorFullName: actor.fullName,
        actorRole: actor.role,
        timestamp: actor.timestamp,
        isSilentEdit: false,
      } satisfies InventoryHistoryEvent);
    });
  }

  if (input.returnBackupLoan) {
    const { listLoans, returnLoan } = await import('./loanService');
    const loans = await listLoans();
    const linkedLoan = loans.find(
      (l) =>
        l.status === 'ACTIVO' &&
        (l.titularSerial === asset.serial || (warrantyId && l.warrantyId === warrantyId))
    );
    if (linkedLoan) {
      await returnLoan({
        loanId: linkedLoan.id,
        returnedByName: linkedLoan.borrowerName,
        physicalConditionOnReturn: 'Funcional (retorno tras cierre de garantía)',
        accessoriesReturned: linkedLoan.accessories || 'Laptop y cargador',
        returnNotes: `Devuelto automáticamente al cerrar garantía de ${asset.serial}.`,
      });
    }
  }
}

