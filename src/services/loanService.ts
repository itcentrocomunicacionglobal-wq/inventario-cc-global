import type { InventoryHistoryEvent, LaptopAsset, LoanRecord } from '../types';
import { canManageInventory, getCurrentActorSignature } from './authService';
import { getDaysFromTodayNicaragua, getNicaraguaISODate } from './clockService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbRunTransaction } from './db/indexedDbRepository';
import { normalizeCedula } from './validationService';

export async function listLoans(): Promise<LoanRecord[]> {
  const all = await dbGetAll<LoanRecord>('loans');
  return all.sort((a, b) => b.loanDate.localeCompare(a.loanDate));
}

export function getLoanTimingState(loan: LoanRecord): 'DEVUELTO' | 'VENCIDO' | 'POR_VENCER' | 'ACTIVO' {
  if (loan.status === 'DEVUELTO') return 'DEVUELTO';
  const remaining = getDaysFromTodayNicaragua(loan.expectedReturnDate);
  if (remaining < 0) return 'VENCIDO';
  if (remaining <= 3) return 'POR_VENCER';
  return 'ACTIVO';
}

export async function createLoan(input: {
  assetId: string;
  borrowerName: string;
  borrowerCedula?: string;
  borrowerDepartment: string;
  isExternal: boolean;
  reason: string;
  expectedReturnDate: string;
  accessories: string;
  physicalConditionOnLoan: string;
  notes?: string;
  maintenanceExpeditionId?: string;
  warrantyId?: string;
  titularSerial?: string;
}): Promise<LoanRecord> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para registrar préstamos.');
  }

  const borrowerName = input.borrowerName.trim();
  if (!borrowerName) throw new Error('Debe indicar la persona que recibe el equipo.');
  if (!input.expectedReturnDate) throw new Error('Debe indicar la fecha prevista de devolución.');

  const today = getNicaraguaISODate();
  if (input.expectedReturnDate < today) {
    throw new Error('La fecha prevista de devolución no puede ser anterior a la fecha de entrega.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');
  if (asset.isLoaned) {
    throw new Error(`El equipo ${asset.serial} ya tiene un préstamo activo.`);
  }
  if (asset.primaryStatus === 'MANTENIMIENTO_INTERIOR') {
    throw new Error(`El equipo ${asset.serial} está en MANTENIMIENTO_INTERIOR y no puede prestarse.`);
  }
  if (asset.isLost) {
    throw new Error(`El equipo ${asset.serial} está reportado como perdido y no puede prestarse.`);
  }

  const actor = getCurrentActorSignature();
  const loan: LoanRecord = {
    id: generateId('loan'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    assetModel: asset.exactModel,
    borrowerName,
    borrowerCedula: input.borrowerCedula ? normalizeCedula(input.borrowerCedula) : '',
    borrowerDepartment: input.borrowerDepartment.trim() || (input.isExternal ? 'Externo' : ''),
    isExternal: input.isExternal,
    reason: input.reason.trim(),
    accessories: input.accessories.trim(),
    physicalConditionOnLoan: input.physicalConditionOnLoan.trim(),
    loanDate: actor.timestamp,
    expectedReturnDate: input.expectedReturnDate,
    deliveredBy: actor,
    notes: (input.notes || '').trim(),
    maintenanceExpeditionId: input.maintenanceExpeditionId,
    warrantyId: input.warrantyId,
    titularSerial: input.titularSerial,
    status: 'ACTIVO',
    createdAt: actor.timestamp,
    updatedAt: actor.timestamp,
  };

  // NOTE: Per rule 14.1, primaryStatus is NOT changed to ASIGNADO when loaned.
  const updatedAsset: LaptopAsset = {
    ...asset,
    isLoaned: true,
    loanDetails: {
      activeLoanId: loan.id,
      borrowerName: loan.borrowerName,
      borrowerCedula: loan.borrowerCedula,
      borrowerDepartment: loan.borrowerDepartment,
      loanDate: loan.loanDate,
      expectedReturnDate: loan.expectedReturnDate,
      reason: loan.reason,
      notes: loan.notes,
      titularSerial: loan.titularSerial,
      warrantyId: loan.warrantyId,
    },
    updatedAt: actor.timestamp,
  };

  const event: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'PRESTAMO',
    description: `Préstamo temporal a ${loan.borrowerName}${loan.isExternal ? ' (Externo)' : ''} hasta ${loan.expectedReturnDate}. Motivo: ${loan.reason || 'Sin especificar'}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      loanId: loan.id,
      borrowerName: loan.borrowerName,
      borrowerCedula: loan.borrowerCedula,
      expectedReturnDate: loan.expectedReturnDate,
      accessories: loan.accessories,
      physicalConditionOnLoan: loan.physicalConditionOnLoan,
    },
  };

  await dbRunTransaction(['loans', 'assets', 'history'], (stores) => {
    stores.loans.put(loan);
    stores.assets.put(updatedAsset);
    stores.history.put(event);
  });

  return loan;
}

export async function returnLoan(input: {
  loanId: string;
  returnedByName: string;
  physicalConditionOnReturn: string;
  accessoriesReturned: string;
  returnNotes?: string;
  incidentsOnReturn?: string;
  sendToMaintenance?: boolean;
}): Promise<LoanRecord> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para registrar devoluciones.');
  }

  const loan = await dbGetById<LoanRecord>('loans', input.loanId);
  if (!loan) throw new Error('Préstamo no encontrado.');
  if (loan.status !== 'ACTIVO') throw new Error('Este préstamo ya fue devuelto.');

  const asset = await dbGetById<LaptopAsset>('assets', loan.assetId);
  if (!asset) throw new Error('Equipo vinculado no encontrado.');

  const actor = getCurrentActorSignature();
  const updatedLoan: LoanRecord = {
    ...loan,
    status: 'DEVUELTO',
    returnedAt: actor.timestamp,
    returnedByName: input.returnedByName.trim() || loan.borrowerName,
    receivedBy: actor,
    physicalConditionOnReturn: input.physicalConditionOnReturn.trim(),
    accessoriesReturned: input.accessoriesReturned.trim(),
    returnNotes: (input.returnNotes || '').trim(),
    incidentsOnReturn: (input.incidentsOnReturn || '').trim(),
    updatedAt: actor.timestamp,
  };

  const updatedAsset: LaptopAsset = {
    ...asset,
    isLoaned: false,
    loanDetails: null,
    primaryStatus: input.sendToMaintenance ? 'MANTENIMIENTO_INTERIOR' : asset.primaryStatus,
    updatedAt: actor.timestamp,
  };

  const event: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'DEVOLUCION',
    description: `Devolución de préstamo de ${updatedLoan.returnedByName}. Estado físico: ${updatedLoan.physicalConditionOnReturn}.${updatedLoan.incidentsOnReturn ? ` Incidencias: ${updatedLoan.incidentsOnReturn}.` : ''}${input.sendToMaintenance ? ' Enviado a MANTENIMIENTO_INTERIOR.' : ''}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      loanId: loan.id,
      returnedByName: updatedLoan.returnedByName,
      physicalConditionOnReturn: updatedLoan.physicalConditionOnReturn,
      incidentsOnReturn: updatedLoan.incidentsOnReturn,
      sendToMaintenance: Boolean(input.sendToMaintenance),
    },
  };

  await dbRunTransaction(['loans', 'assets', 'history'], (stores) => {
    stores.loans.put(updatedLoan);
    stores.assets.put(updatedAsset);
    stores.history.put(event);
  });

  return updatedLoan;
}
