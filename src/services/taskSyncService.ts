import type {
  ActorSignature,
  LaptopAsset,
  LoanRecord,
  MaintenanceExpedition,
  WarrantyRecord,
} from '../types';
import type { TaskItem, TaskMovementType, TaskPriority } from '../types/extended';
import { getActiveSessionSync } from './authService';
import { getNicaraguaTimestamp, NICARAGUA_TIMEZONE } from './clockService';
import { generateId } from './cryptoService';
import { dbGetAll, dbRunTransaction } from './db/indexedDbRepository';
import { getLoanTimingState } from './loanService';
import { getTeleworkAlertStatus } from './teleworkService';
import { getWarrantyAlertLevel } from './warrantyService';
import { isDossierTaskType } from './collaboratorDossierService';

export const OPERATIONAL_AUTO_TASK_TYPES: TaskMovementType[] = [
  'MANTENIMIENTO_SEGUIMIENTO',
  'VENCIMIENTO_PRESTAMO',
  'VENCIMIENTO_TELETRABAJO',
  'GARANTIA_ATENCION',
];

export function isOperationalAutoTaskType(type: TaskMovementType): boolean {
  return OPERATIONAL_AUTO_TASK_TYPES.includes(type);
}

export function isSystemManagedTaskType(type: TaskMovementType): boolean {
  return isDossierTaskType(type) || isOperationalAutoTaskType(type);
}

export function buildOperationalTaskDedupKey(
  type: TaskMovementType,
  entityId: string
): string {
  return `OP::${type}::${entityId}`;
}

export interface OperationalTaskSpec {
  dedupKey: string;
  movementType: TaskMovementType;
  priority: TaskPriority;
  title: string;
  description: string;
  assetId: string;
  serial: string;
  consecutiveNumber: string;
  collaboratorName: string;
  cedula: string;
  dueDate?: string;
  targetRoute: string;
  responsibleRole: string;
  missingDataReason: string;
  observations: string;
}

function getSystemOrActiveActor(): ActorSignature {
  const session = getActiveSessionSync();
  if (session) {
    return {
      id: session.userId,
      username: session.username,
      fullName: session.fullName,
      role: session.role,
      timestamp: getNicaraguaTimestamp(),
      timezone: NICARAGUA_TIMEZONE,
    };
  }
  return {
    id: 'system',
    username: 'sistema',
    fullName: 'Sistema INVENTARIO CC-GLOBAL',
    role: 'SUPER_ADMIN',
    timestamp: getNicaraguaTimestamp(),
    timezone: NICARAGUA_TIMEZONE,
  };
}

function emitTasksUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ccglobal:tasks-updated'));
  }
}

/**
 * Pure computation of operational tasks from the live IndexedDB records.
 * Exposed for deterministic unit testing without browser DOM or IndexedDB.
 */
export function computeOperationalTaskSpecs(input: {
  maintenance: MaintenanceExpedition[];
  loans: LoanRecord[];
  assets: LaptopAsset[];
  warranties: WarrantyRecord[];
  now?: Date;
}): OperationalTaskSpec[] {
  const now = input.now || new Date();
  const specs: OperationalTaskSpec[] = [];
  const activeAssetMap = new Map<string, LaptopAsset>();
  for (const a of input.assets) {
    if (!a.deletedAt) activeAssetMap.set(a.id, a);
  }

  // 1. Open maintenance expeditions
  for (const exp of input.maintenance) {
    if (exp.status === 'CERRADO') continue;
    if (!activeAssetMap.has(exp.assetId)) continue;
    const isHigh =
      exp.priority === 'CRITICA' ||
      exp.priority === 'ALTA' ||
      exp.status === 'PENDIENTE_REPUESTO' ||
      exp.status === 'NO_REPARABLE';
    specs.push({
      dedupKey: buildOperationalTaskDedupKey('MANTENIMIENTO_SEGUIMIENTO', exp.id),
      movementType: 'MANTENIMIENTO_SEGUIMIENTO',
      priority: isHigh ? 'ALTA' : 'MEDIA',
      title: `Mantenimiento abierto · ${exp.expeditionCode}`,
      description: `Equipo #${exp.assetConsecutive} (${exp.assetSerial}) en estado ${exp.status.replace(/_/g, ' ')}. Prioridad: ${exp.priority}.`,
      assetId: exp.assetId,
      serial: exp.assetSerial,
      consecutiveNumber: String(exp.assetConsecutive),
      collaboratorName: exp.deliveredByName || '',
      cedula: exp.deliveredByCedula || '',
      targetRoute: `/mantenimiento?exp=${encodeURIComponent(exp.id)}`,
      responsibleRole: 'IT',
      missingDataReason: `Expediente ${exp.expeditionCode} (${exp.status.replace(/_/g, ' ')})`,
      observations: exp.problemDescription || exp.intakeReason || '',
    });
  }

  // 2. Active loans overdue or due within 3 days
  for (const loan of input.loans) {
    if (loan.status !== 'ACTIVO') continue;
    if (!activeAssetMap.has(loan.assetId)) continue;
    const timing = getLoanTimingState(loan);
    if (timing !== 'VENCIDO' && timing !== 'POR_VENCER') continue;
    const overdue = timing === 'VENCIDO';
    specs.push({
      dedupKey: buildOperationalTaskDedupKey('VENCIMIENTO_PRESTAMO', loan.id),
      movementType: 'VENCIMIENTO_PRESTAMO',
      priority: overdue ? 'ALTA' : 'MEDIA',
      title: overdue
        ? `Préstamo vencido · #${loan.assetConsecutive}`
        : `Préstamo por vencer · #${loan.assetConsecutive}`,
      description: `${loan.assetSerial} prestado a ${loan.borrowerName}. Fecha prevista de devolución: ${loan.expectedReturnDate}.`,
      assetId: loan.assetId,
      serial: loan.assetSerial,
      consecutiveNumber: String(loan.assetConsecutive),
      collaboratorName: loan.borrowerName,
      cedula: loan.borrowerCedula || '',
      dueDate: loan.expectedReturnDate,
      targetRoute: `/prestamos?loan=${encodeURIComponent(loan.id)}`,
      responsibleRole: 'IT',
      missingDataReason: overdue ? 'Devolución vencida' : 'Vence en 3 días o menos',
      observations: loan.reason || loan.notes || '',
    });
  }

  // 3. Active non-indefinite telework expired or expiring within 7 days
  for (const asset of input.assets) {
    if (asset.deletedAt) continue;
    if (!asset.telework?.isActive || asset.telework.isIndefinite) continue;
    const alert = getTeleworkAlertStatus(asset.telework.endDate, asset.telework.isIndefinite, now);
    if (alert !== 'VENCIDA' && alert !== 'MENOS_1_HORA' && alert !== '7_DIAS') continue;
    const isUrgent = alert === 'VENCIDA' || alert === 'MENOS_1_HORA';
    const holderName =
      asset.telework.externalCollaborator?.fullName || asset.assignedUser?.fullName || '';
    const holderCedula =
      asset.telework.externalCollaborator?.cedula || asset.assignedUser?.cedula || '';
    const label =
      alert === 'VENCIDA'
        ? 'Teletrabajo vencido'
        : alert === 'MENOS_1_HORA'
        ? 'Teletrabajo vence en menos de 1 hora'
        : 'Teletrabajo por vencer (≤7 días)';
    specs.push({
      dedupKey: buildOperationalTaskDedupKey('VENCIMIENTO_TELETRABAJO', asset.id),
      movementType: 'VENCIMIENTO_TELETRABAJO',
      priority: isUrgent ? 'ALTA' : 'MEDIA',
      title: `${label} · #${asset.consecutiveNumber}`,
      description: `Equipo ${asset.serial}${holderName ? ` asignado a ${holderName}` : ''}. Fecha fin: ${asset.telework.endDate || '—'}.`,
      assetId: asset.id,
      serial: asset.serial,
      consecutiveNumber: String(asset.consecutiveNumber),
      collaboratorName: holderName,
      cedula: holderCedula,
      dueDate: asset.telework.endDate,
      targetRoute: `/teletrabajo?asset=${encodeURIComponent(asset.id)}`,
      responsibleRole: 'RRHH',
      missingDataReason: label,
      observations: asset.telework.authorizationReference || asset.telework.notes || '',
    });
  }

  // 4. Warranties with open claims or expiring within 30 days
  for (const w of input.warranties) {
    if (w.processStatus === 'CERRADA') continue;
    if (!activeAssetMap.has(w.assetId)) continue;
    const hasOpenClaim = (w.claims || []).some(
      (c) => c.status !== 'CERRADA' && c.status !== 'DEVUELTA'
    );
    const level = getWarrantyAlertLevel(w);
    const expiringSoon = level === 'VENCIDA' || level === '15_DIAS' || level === '30_DIAS';
    if (!hasOpenClaim && !expiringSoon) continue;
    const isHigh = hasOpenClaim || level === 'VENCIDA' || level === '15_DIAS';
    const reasonText = hasOpenClaim
      ? 'Reclamo de garantía abierto'
      : level === 'VENCIDA'
      ? 'Garantía vencida'
      : level === '15_DIAS'
      ? 'Garantía vence en ≤15 días'
      : 'Garantía vence en ≤30 días';
    specs.push({
      dedupKey: buildOperationalTaskDedupKey('GARANTIA_ATENCION', w.id),
      movementType: 'GARANTIA_ATENCION',
      priority: isHigh ? 'ALTA' : 'MEDIA',
      title: `${reasonText} · #${w.assetConsecutive}`,
      description: `Equipo ${w.assetSerial} (${w.provider}). Vencimiento: ${w.expirationDate || '—'}. Estado: ${w.processStatus.replace(/_/g, ' ')}.`,
      assetId: w.assetId,
      serial: w.assetSerial,
      consecutiveNumber: String(w.assetConsecutive),
      collaboratorName: '',
      cedula: '',
      dueDate: w.expirationDate || undefined,
      targetRoute: `/garantias?warranty=${encodeURIComponent(w.id)}`,
      responsibleRole: 'IT',
      missingDataReason: reasonText,
      observations: w.observations || '',
    });
  }

  return specs;
}

/**
 * Synchronizes operational alerts (maintenance, loans, telework, warranties)
 * into the central `tasks` IndexedDB store as a single source of truth.
 * Deduplicates by `OP::<type>::<entityId>` and auto-resolves completed items.
 */
export async function syncAllOperationalTasks(): Promise<{
  created: number;
  updated: number;
  resolved: number;
}> {
  const [maintenance, loans, assets, warranties, existingTasks] = await Promise.all([
    dbGetAll<MaintenanceExpedition>('maintenance'),
    dbGetAll<LoanRecord>('loans'),
    dbGetAll<LaptopAsset>('assets'),
    dbGetAll<WarrantyRecord>('warranties'),
    dbGetAll<TaskItem>('tasks'),
  ]);

  const specs = computeOperationalTaskSpecs({
    maintenance,
    loans,
    assets,
    warranties,
    now: new Date(),
  });

  const desiredKeys = new Set(specs.map((s) => s.dedupKey));
  const actor = getSystemOrActiveActor();
  const nowISO = actor.timestamp;
  const toPut: TaskItem[] = [];
  let created = 0;
  let updated = 0;
  let resolved = 0;

  const existingByKey = new Map<string, TaskItem[]>();
  for (const t of existingTasks) {
    if (!isOperationalAutoTaskType(t.movementType)) continue;
    const list = existingByKey.get(t.dedupKey) || [];
    list.push(t);
    existingByKey.set(t.dedupKey, list);
  }

  // Upsert desired operational tasks
  for (const spec of specs) {
    const matches = existingByKey.get(spec.dedupKey) || [];
    const openMatch = matches.find((t) => t.status === 'PENDIENTE' || t.status === 'EN_REVISION');
    if (openMatch) {
      const changed =
        openMatch.priority !== spec.priority ||
        openMatch.title !== spec.title ||
        openMatch.description !== spec.description ||
        openMatch.dueDate !== spec.dueDate ||
        openMatch.targetRoute !== spec.targetRoute ||
        openMatch.missingDataReason !== spec.missingDataReason ||
        openMatch.collaboratorName !== spec.collaboratorName ||
        openMatch.cedula !== spec.cedula ||
        openMatch.serial !== spec.serial ||
        openMatch.consecutiveNumber !== spec.consecutiveNumber;

      if (changed) {
        toPut.push({
          ...openMatch,
          priority: spec.priority,
          title: spec.title,
          description: spec.description,
          dueDate: spec.dueDate,
          targetRoute: spec.targetRoute,
          assetId: spec.assetId,
          serial: spec.serial,
          consecutiveNumber: spec.consecutiveNumber,
          collaboratorName: spec.collaboratorName,
          cedula: spec.cedula,
          missingDataReason: spec.missingDataReason,
          responsibleRole: spec.responsibleRole,
          observations: spec.observations || openMatch.observations,
          updatedAt: nowISO,
        });
        updated++;
      }
      continue;
    }

    const newTask: TaskItem = {
      id: generateId('tsk'),
      movementType: spec.movementType,
      status: 'PENDIENTE',
      priority: spec.priority,
      title: spec.title,
      description: spec.description,
      dueDate: spec.dueDate,
      targetRoute: spec.targetRoute,
      source: 'INVENTARIO',
      linkedSources: [
        {
          source: 'INVENTARIO',
          reference: spec.dedupKey,
          receivedAt: nowISO,
          note: 'Generada automáticamente desde el módulo operativo.',
        },
      ],
      assetId: spec.assetId,
      relatedAssetIds: [spec.assetId],
      collaboratorName: spec.collaboratorName,
      cedula: spec.cedula,
      consecutiveNumber: spec.consecutiveNumber,
      serial: spec.serial,
      missingDataReason: spec.missingDataReason,
      responsibleName: spec.responsibleRole,
      responsibleRole: spec.responsibleRole,
      observations: spec.observations,
      createdBy: actor,
      createdAt: nowISO,
      updatedAt: nowISO,
      dedupKey: spec.dedupKey,
    };
    toPut.push(newTask);
    created++;
  }

  // Auto-resolve open operational tasks whose real condition is no longer active
  for (const t of existingTasks) {
    if (!isOperationalAutoTaskType(t.movementType)) continue;
    if (t.status !== 'PENDIENTE' && t.status !== 'EN_REVISION') continue;
    if (desiredKeys.has(t.dedupKey)) continue;
    toPut.push({
      ...t,
      status: 'COMPLETADA',
      missingDataReason: '',
      completedBy: actor,
      completedAt: nowISO,
      observations: [t.observations, 'Resuelta automáticamente al cerrarse o regularizarse el registro.']
        .filter(Boolean)
        .join(' | '),
      updatedAt: nowISO,
    });
    resolved++;
  }

  if (toPut.length > 0) {
    await dbRunTransaction(['tasks'], (stores) => {
      for (const task of toPut) {
        stores.tasks.put(task);
      }
    });
    emitTasksUpdated();
  }

  return { created, updated, resolved };
}
