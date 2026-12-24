import type { InventoryHistoryEvent } from '../types';
import type {
  TaskItem,
  TaskMovementType,
  TaskSource,
  TaskStatus,
} from '../types/extended';
import { getCurrentActorSignature } from './authService';
import { generateId } from './cryptoService';
import { dbGetAll, dbGetById, dbPut, dbRunTransaction } from './db/indexedDbRepository';
import { normalizeCedula, normalizeSerial } from './validationService';

export const TASKS_UPDATED_EVENT = 'ccglobal:tasks-updated';
export const DEDUP_WINDOW_MS = 72 * 60 * 60 * 1000; // 72 hours

export const MOVEMENT_TYPE_LABELS: Record<TaskMovementType, string> = {
  ASIGNACION: 'Asignación',
  CAMBIO_EQUIPO: 'Cambio de equipo',
  BAJA_RENUNCIA: 'Baja o renuncia',
  PRESTAMO: 'Préstamo',
  EQUIPO_SIN_CONSECUTIVO: 'Equipo nuevo sin consecutivo',
  INCIDENCIA_OPERATIVA: 'Incidencia operativa',
  FALTA_FOTO_ASOCIADO: 'FALTA FOTO DEL ASOCIADO',
  FALTA_CEDULA_ASOCIADO: 'FALTA CÉDULA DEL ASOCIADO',
  MANTENIMIENTO_SEGUIMIENTO: 'Seguimiento de mantenimiento',
  VENCIMIENTO_PRESTAMO: 'Vencimiento de préstamo',
  VENCIMIENTO_TELETRABAJO: 'Vencimiento de teletrabajo',
  GARANTIA_ATENCION: 'Atención de garantía',
};

export const TASK_SOURCE_LABELS: Record<TaskSource, string> = {
  MANUAL: 'Registro manual IT/RRHH',
  WHATSAPP_FUTURO: 'WhatsApp Global RH&IT',
  ROUJI_FUTURO: 'Excel Rouji',
  INVENTARIO: 'Inventario interno',
};

function notifyTasksUpdated() {
  window.dispatchEvent(new CustomEvent(TASKS_UPDATED_EVENT));
}

export function buildTaskDedupKey(serial: string, movementType: TaskMovementType): string {
  return `${normalizeSerial(serial)}::${movementType}`;
}

export function detectMissingDataReason(input: {
  serial?: string;
  consecutiveNumber?: string;
  cedula?: string;
  collaboratorName?: string;
  movementType: TaskMovementType;
  photoUrl?: string;
  explicitReason?: string;
}): string {
  if (input.explicitReason?.trim()) return input.explicitReason.trim();
  const missing: string[] = [];
  if (!input.serial?.trim()) missing.push('Falta serial');
  if (input.movementType !== 'EQUIPO_SIN_CONSECUTIVO' && !input.consecutiveNumber?.trim()) {
    missing.push('Falta consecutivo');
  }
  if (
    ['ASIGNACION', 'CAMBIO_EQUIPO', 'BAJA_RENUNCIA'].includes(input.movementType) &&
    !input.cedula?.trim()
  ) {
    missing.push('Falta cédula');
  }
  if (
    ['ASIGNACION', 'CAMBIO_EQUIPO'].includes(input.movementType) &&
    !input.photoUrl?.trim()
  ) {
    missing.push('Falta fotografía obligatoria');
  }
  return missing.join(' · ');
}

export async function listTasks(): Promise<TaskItem[]> {
  const all = await dbGetAll<TaskItem>('tasks');
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface CreateOrMergeTaskInput {
  movementType: TaskMovementType;
  source?: TaskSource;
  sourceReference?: string;
  collaboratorName?: string;
  cedula?: string;
  consecutiveNumber?: string;
  serial?: string;
  photoUrl?: string;
  missingDataReason?: string;
  responsibleName?: string;
  observations?: string;
}

/**
 * Registers a task or merges it into an existing open/pending/review task
 * sharing the same serial and movementType within the 72-hour operational window.
 * Preserves existing photos and non-empty fields across sources (e.g. WhatsApp + Rouji).
 */
export async function createOrMergeTask(
  input: CreateOrMergeTaskInput
): Promise<{ task: TaskItem; merged: boolean }> {
  const actor = getCurrentActorSignature();
  const nowISO = actor.timestamp;
  const nowMs = new Date(nowISO).getTime();

  const normSerial = normalizeSerial(input.serial);
  const normCedula = input.cedula ? normalizeCedula(input.cedula) : '';
  const normConsec = (input.consecutiveNumber || '').trim();
  const source: TaskSource = input.source || 'MANUAL';
  const dedupKey = buildTaskDedupKey(normSerial, input.movementType);

  const all = await listTasks();
  const duplicate = normSerial
    ? all.find((t) => {
        if (t.status === 'DESCARTADA') return false;
        if (t.dedupKey !== dedupKey) return false;
        const createdMs = new Date(t.createdAt).getTime();
        if (Number.isNaN(createdMs)) return false;
        return Math.abs(nowMs - createdMs) <= DEDUP_WINDOW_MS;
      })
    : undefined;

  if (duplicate) {
    const mergedPhoto = duplicate.photoUrl || input.photoUrl;
    const mergedName = duplicate.collaboratorName || (input.collaboratorName || '').trim();
    const mergedCedula = duplicate.cedula || normCedula;
    const mergedConsec = duplicate.consecutiveNumber || normConsec;
    const mergedMissing = detectMissingDataReason({
      serial: duplicate.serial || normSerial,
      consecutiveNumber: mergedConsec,
      cedula: mergedCedula,
      collaboratorName: mergedName,
      movementType: duplicate.movementType,
      photoUrl: mergedPhoto,
      explicitReason: input.missingDataReason,
    });

    const nextStatus: TaskStatus =
      duplicate.status === 'COMPLETADA'
        ? 'COMPLETADA'
        : mergedMissing
        ? 'EN_REVISION'
        : 'PENDIENTE';

    const updated: TaskItem = {
      ...duplicate,
      collaboratorName: mergedName,
      cedula: mergedCedula,
      consecutiveNumber: mergedConsec,
      photoUrl: mergedPhoto,
      missingDataReason: duplicate.status === 'COMPLETADA' ? '' : mergedMissing,
      status: nextStatus,
      observations: [duplicate.observations, (input.observations || '').trim()]
        .filter(Boolean)
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .join(' | '),
      linkedSources: [
        ...duplicate.linkedSources,
        {
          source,
          reference: input.sourceReference?.trim(),
          receivedAt: nowISO,
          note: `Vinculada dentro de ventana de 72 h sin duplicar tarea.`,
        },
      ],
      updatedAt: nowISO,
    };

    await dbPut('tasks', updated);
    notifyTasksUpdated();
    return { task: updated, merged: true };
  }

  const missingDataReason = detectMissingDataReason({
    serial: normSerial,
    consecutiveNumber: normConsec,
    cedula: normCedula,
    collaboratorName: input.collaboratorName,
    movementType: input.movementType,
    photoUrl: input.photoUrl,
    explicitReason: input.missingDataReason,
  });

  const task: TaskItem = {
    id: generateId('tsk'),
    movementType: input.movementType,
    status: missingDataReason ? 'EN_REVISION' : 'PENDIENTE',
    source,
    linkedSources: [
      {
        source,
        reference: input.sourceReference?.trim(),
        receivedAt: nowISO,
      },
    ],
    collaboratorName: (input.collaboratorName || '').trim(),
    cedula: normCedula,
    consecutiveNumber: normConsec,
    serial: normSerial,
    photoUrl: input.photoUrl,
    missingDataReason,
    responsibleName: (input.responsibleName || actor.fullName).trim(),
    responsibleRole: actor.role,
    observations: (input.observations || '').trim(),
    createdBy: actor,
    createdAt: nowISO,
    updatedAt: nowISO,
    dedupKey,
  };

  await dbRunTransaction(['tasks', 'history'], (stores) => {
    stores.tasks.put(task);
    stores.history.put({
      id: generateId('evt'),
      assetId: '__SYSTEM__',
      assetSerial: task.serial || undefined,
      eventType: 'ALTA',
      description: `Tarea registrada en campanita central (${MOVEMENT_TYPE_LABELS[task.movementType]}): ${task.serial || 'Sin serial'} · Estado: ${task.status}.`,
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: nowISO,
      isSilentEdit: false,
    } satisfies InventoryHistoryEvent);
  });

  notifyTasksUpdated();
  return { task, merged: false };
}

/**
 * Updates incomplete task fields and automatically promotes EN_REVISION -> PENDIENTE
 * once missing details are resolved.
 */
export async function updateTaskDetails(input: {
  taskId: string;
  collaboratorName: string;
  cedula: string;
  consecutiveNumber: string;
  serial: string;
  photoUrl?: string;
  observations: string;
  missingDataReason?: string;
}): Promise<TaskItem> {
  const existing = await dbGetById<TaskItem>('tasks', input.taskId);
  if (!existing) throw new Error('Tarea no encontrada.');
  if (existing.status === 'COMPLETADA') {
    throw new Error('Esta tarea ya fue completada por otro operador.');
  }

  const actor = getCurrentActorSignature();
  const serial = normalizeSerial(input.serial);
  const cedula = input.cedula ? normalizeCedula(input.cedula) : '';
  const consecutiveNumber = input.consecutiveNumber.trim();
  const photoUrl = input.photoUrl ?? existing.photoUrl;

  const missingDataReason = detectMissingDataReason({
    serial,
    consecutiveNumber,
    cedula,
    collaboratorName: input.collaboratorName,
    movementType: existing.movementType,
    photoUrl,
    explicitReason: input.missingDataReason,
  });

  const updated: TaskItem = {
    ...existing,
    serial,
    cedula,
    consecutiveNumber,
    collaboratorName: input.collaboratorName.trim(),
    photoUrl,
    observations: input.observations.trim(),
    missingDataReason,
    status: existing.status === 'DESCARTADA' ? 'DESCARTADA' : missingDataReason ? 'EN_REVISION' : 'PENDIENTE',
    dedupKey: buildTaskDedupKey(serial, existing.movementType),
    updatedAt: actor.timestamp,
  };

  await dbPut('tasks', updated);
  notifyTasksUpdated();
  return updated;
}

/**
 * Confirms/completes a task with single-execution protection so IT and RRHH
 * cannot execute the same operation twice.
 */
export async function confirmTask(taskId: string, note?: string): Promise<TaskItem> {
  const existing = await dbGetById<TaskItem>('tasks', taskId);
  if (!existing) throw new Error('Tarea no encontrada.');
  if (existing.status === 'COMPLETADA') {
    throw new Error(
      `Esta operación ya fue confirmada por ${existing.completedBy?.fullName || 'otro operador'}.`
    );
  }
  if (existing.status === 'DESCARTADA') {
    throw new Error('Reabra la tarea antes de confirmarla.');
  }
  if (
    existing.movementType === 'FALTA_FOTO_ASOCIADO' ||
    existing.movementType === 'FALTA_CEDULA_ASOCIADO'
  ) {
    throw new Error(
      'Esta tarea se resuelve automáticamente únicamente al guardar la fotografía o cédula válida en el expediente del colaborador.'
    );
  }
  if (
    existing.movementType === 'MANTENIMIENTO_SEGUIMIENTO' ||
    existing.movementType === 'VENCIMIENTO_PRESTAMO' ||
    existing.movementType === 'VENCIMIENTO_TELETRABAJO' ||
    existing.movementType === 'GARANTIA_ATENCION'
  ) {
    throw new Error(
      'Esta alerta operativa se resuelve automáticamente únicamente al atender el registro real en su módulo correspondiente.'
    );
  }

  const actor = getCurrentActorSignature();
  const updated: TaskItem = {
    ...existing,
    status: 'COMPLETADA',
    missingDataReason: '',
    completedBy: actor,
    completedAt: actor.timestamp,
    responsibleName: actor.fullName,
    responsibleRole: actor.role,
    observations: note?.trim()
      ? [existing.observations, note.trim()].filter(Boolean).join(' | ')
      : existing.observations,
    updatedAt: actor.timestamp,
  };

  await dbRunTransaction(['tasks', 'history'], (stores) => {
    stores.tasks.put(updated);
    stores.history.put({
      id: generateId('evt'),
      assetId: '__SYSTEM__',
      assetSerial: updated.serial || undefined,
      eventType: 'ALTA',
      description: `Tarea confirmada (${MOVEMENT_TYPE_LABELS[updated.movementType]}): ${updated.serial || 'Sin serial'} — ${updated.collaboratorName || 'Sin colaborador'}.`,
      actorId: actor.id,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: actor.timestamp,
      isSilentEdit: false,
    } satisfies InventoryHistoryEvent);
  });

  notifyTasksUpdated();
  return updated;
}

export async function discardTask(taskId: string, reason: string): Promise<TaskItem> {
  const existing = await dbGetById<TaskItem>('tasks', taskId);
  if (!existing) throw new Error('Tarea no encontrada.');
  if (existing.status === 'COMPLETADA') {
    throw new Error('No se puede descartar una tarea ya completada. Reábrala primero si corresponde.');
  }
  if (
    existing.movementType === 'FALTA_FOTO_ASOCIADO' ||
    existing.movementType === 'FALTA_CEDULA_ASOCIADO'
  ) {
    throw new Error(
      'No se puede descartar una alerta obligatoria de expediente faltante. Complete el dato correspondiente.'
    );
  }
  if (
    existing.movementType === 'MANTENIMIENTO_SEGUIMIENTO' ||
    existing.movementType === 'VENCIMIENTO_PRESTAMO' ||
    existing.movementType === 'VENCIMIENTO_TELETRABAJO' ||
    existing.movementType === 'GARANTIA_ATENCION'
  ) {
    throw new Error(
      'No se puede descartar una alerta operativa sincronizada. Atienda o cierre el registro en su módulo.'
    );
  }
  const actor = getCurrentActorSignature();
  const updated: TaskItem = {
    ...existing,
    status: 'DESCARTADA',
    discardReason: reason.trim() || 'Descartada por operador',
    updatedAt: actor.timestamp,
  };
  await dbPut('tasks', updated);
  notifyTasksUpdated();
  return updated;
}

export async function reopenTask(taskId: string): Promise<TaskItem> {
  const existing = await dbGetById<TaskItem>('tasks', taskId);
  if (!existing) throw new Error('Tarea no encontrada.');
  const actor = getCurrentActorSignature();
  const missingDataReason = detectMissingDataReason({
    serial: existing.serial,
    consecutiveNumber: existing.consecutiveNumber,
    cedula: existing.cedula,
    collaboratorName: existing.collaboratorName,
    movementType: existing.movementType,
    photoUrl: existing.photoUrl,
  });

  const updated: TaskItem = {
    ...existing,
    status: missingDataReason ? 'EN_REVISION' : 'PENDIENTE',
    missingDataReason,
    completedBy: undefined,
    completedAt: undefined,
    discardReason: undefined,
    updatedAt: actor.timestamp,
  };
  await dbPut('tasks', updated);
  notifyTasksUpdated();
  return updated;
}

/**
 * Extension point reserved for future Visual Studio Code integrations
 * (Intelligent Rouji Excel Assistant and WhatsApp Global RH&IT Assistant).
 * Automatically routes incoming events through the 72-hour deduplication window.
 */
export async function ingestExternalTask(payload: CreateOrMergeTaskInput) {
  return createOrMergeTask(payload);
}
