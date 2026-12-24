import type {
  InventoryHistoryEvent,
  LaptopAsset,
  MaintenanceDiagnosisEntry,
  MaintenanceExpedition,
  MaintenancePriority,
  MaintenanceRepairEntry,
  MaintenanceStatus,
} from '../types';
import { canManageInventory, getCurrentActorSignature } from './authService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbRunTransaction } from './db/indexedDbRepository';
import { createLoan } from './loanService';

export async function listMaintenanceExpeditions(): Promise<MaintenanceExpedition[]> {
  const all = await dbGetAll<MaintenanceExpedition>('maintenance');
  return all.sort((a, b) => b.intakeDate.localeCompare(a.intakeDate));
}

export async function intakeToMaintenance(input: {
  assetId: string;
  deliveredByName: string;
  deliveredByCedula?: string;
  department: string;
  intakeReason: string;
  problemDescription?: string;
  physicalConditionOnIntake: string;
  accessoriesReceived: string;
  assignedTechnician: string;
  priority: MaintenancePriority;
  observations: string;
  releaseAssignmentIfAssigned?: boolean;
}): Promise<MaintenanceExpedition> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para ingresar equipos a mantenimiento.');
  }
  if (!input.intakeReason.trim()) {
    throw new Error('El motivo de ingreso es obligatorio.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');

  if (asset.primaryStatus === 'ASIGNADO' && !input.releaseAssignmentIfAssigned) {
    throw new Error(
      'El equipo está ASIGNADO. Documente la recepción del colaborador y confirme el ingreso antes de continuar.'
    );
  }
  if (asset.isLoaned) {
    throw new Error('El equipo tiene un préstamo activo. Registre la devolución antes de ingresar a mantenimiento.');
  }

  const allExp = await listMaintenanceExpeditions();
  const nextNum = allExp.length + 1;
  const actor = getCurrentActorSignature();

  const expedition: MaintenanceExpedition = {
    id: generateId('mnt'),
    expeditionCode: `MNT-${String(nextNum).padStart(4, '0')}`,
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    brand: asset.brand,
    exactModel: asset.exactModel,
    deliveredByName: input.deliveredByName.trim() || asset.assignedUser?.fullName || 'Bodega IT',
    deliveredByCedula: input.deliveredByCedula?.trim() || asset.assignedUser?.cedula,
    department: input.department.trim() || asset.assignedUser?.department || 'IT',
    intakeDate: actor.timestamp,
    receivedBy: actor,
    intakeReason: input.intakeReason.trim(),
    problemDescription: (input.problemDescription || '').trim(),
    physicalConditionOnIntake: input.physicalConditionOnIntake.trim(),
    accessoriesReceived: input.accessoriesReceived.trim(),
    assignedTechnician: input.assignedTechnician.trim() || actor.fullName,
    priority: input.priority,
    status: 'RECIBIDO',
    previousPrimaryStatus: asset.primaryStatus,
    observations: input.observations.trim(),
    diagnoses: [],
    repairs: [],
    backupEquipment: null,
    createdAt: actor.timestamp,
    updatedAt: actor.timestamp,
  };

  const updatedAsset: LaptopAsset = {
    ...asset,
    primaryStatus: 'MANTENIMIENTO_INTERIOR',
    assignedUser: input.releaseAssignmentIfAssigned ? null : asset.assignedUser,
    isLeader: input.releaseAssignmentIfAssigned ? false : asset.isLeader,
    telework: input.releaseAssignmentIfAssigned ? { isActive: false } : asset.telework,
    missingPhotoAlert: input.releaseAssignmentIfAssigned ? false : asset.missingPhotoAlert,
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'MANTENIMIENTO',
    description: `Ingreso a Mantenimiento Interior (${expedition.expeditionCode}). Motivo: ${expedition.intakeReason}. Técnico: ${expedition.assignedTechnician}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      expeditionId: expedition.id,
      expeditionCode: expedition.expeditionCode,
      previousStatus: asset.primaryStatus,
      deliveredBy: expedition.deliveredByName,
      priority: expedition.priority,
    },
  };

  await dbRunTransaction(['maintenance', 'assets', 'history'], (stores) => {
    stores.maintenance.put(expedition);
    stores.assets.put(updatedAsset);
    stores.history.put(evt);
  });

  return expedition;
}

export async function addMaintenanceDiagnosis(input: {
  expeditionId: string;
  reportedFailure: string;
  technicalDiagnosis: string;
  affectedComponents: string;
  testsPerformed: string;
  testResults: string;
  recommendation: string;
  newStatus: MaintenanceStatus;
}): Promise<MaintenanceExpedition> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para registrar diagnósticos.');
  }
  const exp = await dbGetById<MaintenanceExpedition>('maintenance', input.expeditionId);
  if (!exp) throw new Error('Expediente no encontrado.');
  if (exp.status === 'CERRADO') throw new Error('Este expediente ya está cerrado.');

  const actor = getCurrentActorSignature();
  const entry: MaintenanceDiagnosisEntry = {
    id: generateId('diag'),
    reportedFailure: input.reportedFailure.trim(),
    technicalDiagnosis: input.technicalDiagnosis.trim(),
    affectedComponents: input.affectedComponents.trim(),
    testsPerformed: input.testsPerformed.trim(),
    testResults: input.testResults.trim(),
    recommendation: input.recommendation.trim(),
    technician: actor,
    timestamp: actor.timestamp,
  };

  const updated: MaintenanceExpedition = {
    ...exp,
    status: input.newStatus,
    diagnoses: [entry, ...exp.diagnoses],
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: exp.assetId,
    assetSerial: exp.assetSerial,
    assetConsecutive: exp.assetConsecutive,
    eventType: 'MANTENIMIENTO',
    description: `Diagnóstico registrado en ${exp.expeditionCode}: ${entry.technicalDiagnosis.slice(0, 120)}. Estado: ${input.newStatus}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { expeditionId: exp.id, newStatus: input.newStatus },
  };

  await dbRunTransaction(['maintenance', 'history'], (stores) => {
    stores.maintenance.put(updated);
    stores.history.put(evt);
  });

  return updated;
}

export async function addMaintenanceRepair(input: {
  expeditionId: string;
  workPerformed: string;
  componentRepaired: string;
  componentReplaced: string;
  partUsed: string;
  quantity: number;
  partNumber: string;
  cost: string;
  result: string;
  newStatus: MaintenanceStatus;
}): Promise<MaintenanceExpedition> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para registrar reparaciones.');
  }
  const exp = await dbGetById<MaintenanceExpedition>('maintenance', input.expeditionId);
  if (!exp) throw new Error('Expediente no encontrado.');
  if (exp.status === 'CERRADO') throw new Error('Este expediente ya está cerrado.');

  const actor = getCurrentActorSignature();
  const entry: MaintenanceRepairEntry = {
    id: generateId('rep'),
    workPerformed: input.workPerformed.trim(),
    componentRepaired: input.componentRepaired.trim(),
    componentReplaced: input.componentReplaced.trim(),
    partUsed: input.partUsed.trim(),
    quantity: Math.max(0, Number(input.quantity) || 0),
    partNumber: input.partNumber.trim(),
    cost: input.cost.trim(),
    interventionDate: actor.timestamp,
    technician: actor,
    result: input.result.trim(),
  };

  const updated: MaintenanceExpedition = {
    ...exp,
    status: input.newStatus,
    repairs: [entry, ...exp.repairs],
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: exp.assetId,
    assetSerial: exp.assetSerial,
    assetConsecutive: exp.assetConsecutive,
    eventType: 'MANTENIMIENTO',
    description: `Reparación registrada en ${exp.expeditionCode}: ${entry.workPerformed.slice(0, 120)}${entry.partUsed ? ` (Repuesto: ${entry.partUsed})` : ''}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { expeditionId: exp.id, partUsed: entry.partUsed, partNumber: entry.partNumber },
  };

  await dbRunTransaction(['maintenance', 'history'], (stores) => {
    stores.maintenance.put(updated);
    stores.history.put(evt);
  });

  return updated;
}

export async function linkBackupLoanToExpedition(input: {
  expeditionId: string;
  backupAssetId: string;
  recipientName: string;
  expectedReturnDate: string;
  notes: string;
}): Promise<MaintenanceExpedition> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para asignar equipos de respaldo.');
  }
  const exp = await dbGetById<MaintenanceExpedition>('maintenance', input.expeditionId);
  if (!exp) throw new Error('Expediente no encontrado.');
  if (input.backupAssetId === exp.assetId) {
    throw new Error('El equipo de respaldo debe ser diferente al equipo en mantenimiento.');
  }

  const backupAsset = await dbGetById<LaptopAsset>('assets', input.backupAssetId);
  if (!backupAsset || backupAsset.deletedAt) throw new Error('Equipo de respaldo no encontrado.');

  // Delegate loan creation cleanly to LoanService
  const loan = await createLoan({
    assetId: backupAsset.id,
    borrowerName: input.recipientName.trim() || exp.deliveredByName,
    borrowerDepartment: exp.department,
    isExternal: false,
    reason: `Respaldo por mantenimiento ${exp.expeditionCode} (${exp.assetSerial})`,
    expectedReturnDate: input.expectedReturnDate,
    accessories: 'Laptop y cargador',
    physicalConditionOnLoan: 'Funcional',
    notes: input.notes,
    maintenanceExpeditionId: exp.id,
  });

  const actor = getCurrentActorSignature();
  const updated: MaintenanceExpedition = {
    ...exp,
    backupEquipment: {
      backupAssetId: backupAsset.id,
      backupSerial: backupAsset.serial,
      backupConsecutive: backupAsset.consecutiveNumber,
      recipientName: loan.borrowerName,
      deliveredAt: loan.loanDate,
      expectedReturnDate: loan.expectedReturnDate,
      loanRecordId: loan.id,
      mode: 'PRESTAMO',
      responsible: actor,
      notes: input.notes.trim(),
    },
    updatedAt: actor.timestamp,
  };

  await dbRunTransaction(['maintenance'], (stores) => {
    stores.maintenance.put(updated);
  });

  return updated;
}

export async function closeMaintenanceExpedition(input: {
  expeditionId: string;
  outcome: 'REPARADO' | 'NO_REPARABLE';
  finalDiagnosis: string;
  repairSummary: string;
  testResult: string;
  finalPhysicalCondition: string;
  notes: string;
}): Promise<MaintenanceExpedition> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para cerrar expedientes de mantenimiento.');
  }
  if (!input.finalDiagnosis.trim() || !input.testResult.trim() || !input.finalPhysicalCondition.trim()) {
    throw new Error('Complete diagnóstico final, resultado de pruebas y estado físico final.');
  }

  const exp = await dbGetById<MaintenanceExpedition>('maintenance', input.expeditionId);
  if (!exp) throw new Error('Expediente no encontrado.');
  if (exp.status === 'CERRADO') throw new Error('El expediente ya fue cerrado.');

  const asset = await dbGetById<LaptopAsset>('assets', exp.assetId);
  if (!asset) throw new Error('Equipo vinculado no encontrado.');

  const actor = getCurrentActorSignature();

  const updatedExp: MaintenanceExpedition = {
    ...exp,
    status: 'CERRADO',
    closure: {
      outcome: input.outcome,
      finalDiagnosis: input.finalDiagnosis.trim(),
      repairSummary: input.repairSummary.trim(),
      testResult: input.testResult.trim(),
      finalPhysicalCondition: input.finalPhysicalCondition.trim(),
      closedBy: actor,
      closedAt: actor.timestamp,
      notes: input.notes.trim(),
    },
    updatedAt: actor.timestamp,
  };

  // Per 16.7: REPARADO returns asset to DISPONIBLE. NO_REPARABLE keeps it in MANTENIMIENTO_INTERIOR (never auto-lost).
  const updatedAsset: LaptopAsset = {
    ...asset,
    primaryStatus: input.outcome === 'REPARADO' ? 'DISPONIBLE' : 'MANTENIMIENTO_INTERIOR',
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'MANTENIMIENTO',
    description: `Expediente ${exp.expeditionCode} cerrado como ${input.outcome}. Estado equipo: ${updatedAsset.primaryStatus}. ${input.repairSummary}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { expeditionId: exp.id, outcome: input.outcome, resultingStatus: updatedAsset.primaryStatus },
  };

  await dbRunTransaction(['maintenance', 'assets', 'history'], (stores) => {
    stores.maintenance.put(updatedExp);
    stores.assets.put(updatedAsset);
    stores.history.put(evt);
  });

  return updatedExp;
}

export async function updateMaintenanceExpeditionStatus(input: {
  expeditionId: string;
  newStatus: MaintenanceStatus;
  note: string;
}): Promise<MaintenanceExpedition> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para actualizar el expediente de mantenimiento.');
  }
  const exp = await dbGetById<MaintenanceExpedition>('maintenance', input.expeditionId);
  if (!exp) throw new Error('Expediente no encontrado.');
  if (exp.status === 'CERRADO') throw new Error('Este expediente ya está cerrado.');

  const actor = getCurrentActorSignature();
  const updated: MaintenanceExpedition = {
    ...exp,
    status: input.newStatus,
    observations: input.note.trim()
      ? `${exp.observations ? `${exp.observations} · ` : ''}${input.note.trim()}`
      : exp.observations,
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: exp.assetId,
    assetSerial: exp.assetSerial,
    assetConsecutive: exp.assetConsecutive,
    eventType: 'MANTENIMIENTO',
    description: `Estado interno de mantenimiento ${exp.expeditionCode} actualizado a ${input.newStatus}.${input.note.trim() ? ` ${input.note.trim()}` : ''}`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: { expeditionId: exp.id, newStatus: input.newStatus },
  };

  await dbRunTransaction(['maintenance', 'history'], (stores) => {
    stores.maintenance.put(updated);
    stores.history.put(evt);
  });

  return updated;
}

export function computeAverageMaintenanceDays(expeditions: MaintenanceExpedition[]): number | null {
  const closed = expeditions.filter((e) => e.closure?.closedAt);
  if (closed.length === 0) return null;
  let totalDays = 0;
  for (const e of closed) {
    const start = new Date(e.intakeDate).getTime();
    const end = new Date(e.closure!.closedAt).getTime();
    if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
      totalDays += (end - start) / (1000 * 60 * 60 * 24);
    }
  }
  return Math.round((totalDays / closed.length) * 10) / 10;
}

export async function removeMaintenanceStatus(input: {
  assetId: string;
  expeditionId?: string;
  repairResult: string;
  finalDiagnosis?: string;
  closedAt?: string;
  notes?: string;
}): Promise<{ asset: LaptopAsset; expedition: MaintenanceExpedition }> {
  if (!canManageInventory()) {
    throw new Error('No tiene permisos para retirar el estado de mantenimiento.');
  }
  if (!input.repairResult.trim()) {
    throw new Error('El resultado de la reparación o revisión es obligatorio.');
  }

  const asset = await dbGetById<LaptopAsset>('assets', input.assetId);
  if (!asset || asset.deletedAt) throw new Error('Equipo no encontrado.');

  const actor = getCurrentActorSignature();
  const closedAt = input.closedAt?.trim() || actor.timestamp;
  const finalDiag = (input.finalDiagnosis || '').trim();
  const repairSummary = input.repairResult.trim();
  const extraNotes = (input.notes || '').trim();

  let expedition: MaintenanceExpedition | undefined;
  if (input.expeditionId) {
    expedition = await dbGetById<MaintenanceExpedition>('maintenance', input.expeditionId);
  }

  if (expedition) {
    expedition = {
      ...expedition,
      status: 'CERRADO',
      closure: {
        outcome: 'REPARADO',
        finalDiagnosis: finalDiag || expedition.problemDescription || expedition.intakeReason,
        repairSummary,
        testResult: 'Validado al retirar mantenimiento',
        finalPhysicalCondition: 'Disponible',
        closedBy: actor,
        closedAt,
        notes: extraNotes,
      },
      updatedAt: actor.timestamp,
    };
  } else {
    const allExp = await listMaintenanceExpeditions();
    const nextNum = allExp.length + 1;
    expedition = {
      id: generateId('mnt'),
      expeditionCode: `MNT-${String(nextNum).padStart(4, '0')}`,
      assetId: asset.id,
      assetSerial: asset.serial,
      assetConsecutive: asset.consecutiveNumber,
      brand: asset.brand,
      exactModel: asset.exactModel,
      deliveredByName: 'Registro previo sin expediente',
      department: 'IT',
      intakeDate: actor.timestamp,
      receivedBy: actor,
      intakeReason: 'Motivo previo no registrado',
      problemDescription: '',
      physicalConditionOnIntake: '',
      accessoriesReceived: '',
      assignedTechnician: actor.fullName,
      priority: 'MEDIA',
      status: 'CERRADO',
      previousPrimaryStatus: 'MANTENIMIENTO_INTERIOR',
      observations: extraNotes,
      diagnoses: [],
      repairs: [],
      backupEquipment: null,
      closure: {
        outcome: 'REPARADO',
        finalDiagnosis: finalDiag || 'No especificado al retirar mantenimiento',
        repairSummary,
        testResult: 'Validado al retirar mantenimiento',
        finalPhysicalCondition: 'Disponible',
        closedBy: actor,
        closedAt,
        notes: extraNotes,
      },
      createdAt: actor.timestamp,
      updatedAt: actor.timestamp,
    };
  }

  const updatedAsset: LaptopAsset = {
    ...asset,
    primaryStatus: 'DISPONIBLE',
    updatedAt: actor.timestamp,
  };

  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: asset.id,
    assetSerial: asset.serial,
    assetConsecutive: asset.consecutiveNumber,
    eventType: 'MANTENIMIENTO',
    description: `Mantenimiento retirado (${expedition.expeditionCode}). Resultado: ${repairSummary}.${finalDiag ? ` Diagnóstico final: ${finalDiag}.` : ''} Estado equipo: DISPONIBLE.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      expeditionId: expedition.id,
      expeditionCode: expedition.expeditionCode,
      action: 'QUITAR_MANTENIMIENTO',
      resultingStatus: 'DISPONIBLE',
    },
  };

  await dbRunTransaction(['maintenance', 'assets', 'history'], (stores) => {
    stores.maintenance.put(expedition!);
    stores.assets.put(updatedAsset);
    stores.history.put(evt);
  });

  return { asset: updatedAsset, expedition };
}

