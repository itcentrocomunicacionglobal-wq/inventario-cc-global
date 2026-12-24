import {
  type ActorSignature,
  type CollaboratorRecord,
  type InventoryHistoryEvent,
  type LaptopAsset,
} from '../types';
import type { TaskItem, TaskMovementType } from '../types/extended';
import {
  canManageCollaboratorCedula,
  canManageCollaboratorPhoto,
  getActiveSessionSync,
  getCurrentActorSignature,
} from './authService';
import { getNicaraguaTimestamp, NICARAGUA_TIMEZONE } from './clockService';
import { generateId } from './cryptoService';
import { dbGetAll, dbRunTransaction } from './db/indexedDbRepository';
import { saveImageFile } from './fileService';
import { TASKS_UPDATED_EVENT } from './taskService';
import {
  isValidCedula,
  isValidImageFile,
  maskCedulaForAudit,
  normalizeCedula,
  normalizeText,
  validateStrictCedula,
} from './validationService';

export const MISSING_PHOTO_TASK_TYPE: TaskMovementType = 'FALTA_FOTO_ASOCIADO';
export const MISSING_CEDULA_TASK_TYPE: TaskMovementType = 'FALTA_CEDULA_ASOCIADO';

export function isDossierTaskType(type: TaskMovementType): boolean {
  return type === MISSING_PHOTO_TASK_TYPE || type === MISSING_CEDULA_TASK_TYPE;
}

export function buildCollaboratorTaskDedupKey(
  collaboratorId: string,
  movementType: typeof MISSING_PHOTO_TASK_TYPE | typeof MISSING_CEDULA_TASK_TYPE
): string {
  return `COLLAB::${collaboratorId}::${movementType}`;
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
    window.dispatchEvent(new CustomEvent(TASKS_UPDATED_EVENT));
  }
}

function isOpenTaskStatus(status: TaskItem['status']): boolean {
  return status === 'PENDIENTE' || status === 'EN_REVISION';
}

function findMatchingCollaborator(
  asset: LaptopAsset,
  collaborators: CollaboratorRecord[]
): CollaboratorRecord | undefined {
  const user = asset.assignedUser;
  if (!user) return undefined;

  if (user.collaboratorId) {
    const byId = collaborators.find((c) => c.id === user.collaboratorId);
    if (byId) return byId;
  }

  const assetCedula = normalizeCedula(user.cedula);
  if (isValidCedula(assetCedula)) {
    const byCedula = collaborators.find(
      (c) => isValidCedula(c.cedula) && normalizeCedula(c.cedula) === assetCedula
    );
    if (byCedula) return byCedula;
  }

  const normName = normalizeText(user.fullName);
  if (normName) {
    const byName = collaborators.find((c) => normalizeText(c.fullName) === normName);
    if (byName) return byName;
  }

  return undefined;
}

function assetBelongsToCollaborator(asset: LaptopAsset, collab: CollaboratorRecord): boolean {
  if (asset.deletedAt || asset.primaryStatus !== 'ASIGNADO' || !asset.assignedUser) {
    return false;
  }
  if (asset.assignedUser.collaboratorId) {
    return asset.assignedUser.collaboratorId === collab.id;
  }
  const collabCed = normalizeCedula(collab.cedula);
  const assetCed = normalizeCedula(asset.assignedUser.cedula);
  if (isValidCedula(collabCed) && isValidCedula(assetCed)) {
    return collabCed === assetCed;
  }
  const collabName = normalizeText(collab.fullName);
  const assetName = normalizeText(asset.assignedUser.fullName);
  return Boolean(collabName && assetName && collabName === assetName);
}

/**
 * Pure helper computing whether a collaborator dossier is missing photo or valid cedula.
 */
export function evaluateCollaboratorMissingFlags(collab: Pick<CollaboratorRecord, 'photoUrl' | 'cedula'>): {
  missingPhoto: boolean;
  missingCedula: boolean;
} {
  return {
    missingPhoto: !collab.photoUrl?.trim(),
    missingCedula: !isValidCedula(collab.cedula),
  };
}

let syncInFlight: Promise<{ changed: boolean }> | null = null;

/**
 * Synchronizes the single source of truth across collaborators, assigned assets, and central bell tasks.
 * - Ensures every assigned collaborator has one unique CollaboratorRecord (no duplicates across multiple laptops).
 * - Syncs photoUrl, photoFileId, cedula, missingPhotoAlert, missingCedulaAlert across ALL assigned assets of that collaborator.
 * - Maintains at most ONE open FALTA_FOTO_ASOCIADO task and ONE open FALTA_CEDULA_ASOCIADO task per collaborator.
 * - Never resolves a missing-data task unless the real valid photo or cedula is actually saved.
 */
export async function syncCollaboratorMissingDataTasks(): Promise<{ changed: boolean }> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const [allAssets, allCollaborators, allTasks] = await Promise.all([
      dbGetAll<LaptopAsset>('assets'),
      dbGetAll<CollaboratorRecord>('collaborators'),
      dbGetAll<TaskItem>('tasks'),
    ]);

    const now = getNicaraguaTimestamp();
    const actor = getSystemOrActiveActor();

    const activeAssigned = allAssets.filter(
      (a) => !a.deletedAt && a.primaryStatus === 'ASIGNADO' && a.assignedUser
    );

    const collabById = new Map<string, CollaboratorRecord>(
      allCollaborators.map((c) => [c.id, { ...c }])
    );
    const modifiedCollabs = new Map<string, CollaboratorRecord>();
    const modifiedAssets = new Map<string, LaptopAsset>();
    const modifiedTasks = new Map<string, TaskItem>();

    // Track which active assigned laptops belong to each unique collaborator ID
    const assetsByCollabId = new Map<string, LaptopAsset[]>();

    for (const asset of activeAssigned) {
      const user = asset.assignedUser!;
      let collab = findMatchingCollaborator(asset, Array.from(collabById.values()));

      if (!collab) {
        const cleanCedula = isValidCedula(user.cedula) ? normalizeCedula(user.cedula) : '';
        collab = {
          id: generateId('col'),
          fullName: user.fullName.trim(),
          cedula: cleanCedula,
          department: user.department?.trim() || '',
          position: user.position?.trim() || 'Operador',
          employmentStatus: 'ACTIVO',
          photoUrl: user.photoUrl?.trim() || undefined,
          photoFileId: user.photoFileId || undefined,
          createdAt: now,
          updatedAt: now,
        };
        collabById.set(collab.id, collab);
        modifiedCollabs.set(collab.id, collab);
      } else {
        // Promote real non-empty photo/valid cedula from asset if the authoritative collaborator record lacked it
        let collabChanged = false;
        if (!collab.photoUrl?.trim() && user.photoUrl?.trim()) {
          collab.photoUrl = user.photoUrl;
          collab.photoFileId = user.photoFileId;
          collabChanged = true;
        }
        if (!isValidCedula(collab.cedula) && isValidCedula(user.cedula)) {
          collab.cedula = normalizeCedula(user.cedula);
          collabChanged = true;
        }
        if (!collab.department && user.department?.trim()) {
          collab.department = user.department.trim();
          collabChanged = true;
        }
        if (collabChanged) {
          collab.updatedAt = now;
          modifiedCollabs.set(collab.id, collab);
        }
      }

      const list = assetsByCollabId.get(collab.id) || [];
      list.push(asset);
      assetsByCollabId.set(collab.id, list);
    }

    // Propagate authoritative collaborator dossier fields and indicators to every assigned laptop
    for (const [collabId, collabAssets] of assetsByCollabId.entries()) {
      const collab = collabById.get(collabId)!;
      const { missingPhoto, missingCedula } = evaluateCollaboratorMissingFlags(collab);
      const authCedula = isValidCedula(collab.cedula) ? normalizeCedula(collab.cedula) : '';
      const authPhoto = collab.photoUrl?.trim() || undefined;
      const authPhotoFileId = collab.photoFileId || undefined;

      for (const asset of collabAssets) {
        const user = asset.assignedUser!;
        const needsUpdate =
          user.collaboratorId !== collab.id ||
          (user.cedula || '') !== authCedula ||
          (user.photoUrl || undefined) !== authPhoto ||
          (user.photoFileId || undefined) !== authPhotoFileId ||
          Boolean(asset.missingPhotoAlert) !== missingPhoto ||
          Boolean(asset.missingCedulaAlert) !== missingCedula;

        if (needsUpdate) {
          const updatedAsset: LaptopAsset = {
            ...asset,
            assignedUser: {
              ...user,
              collaboratorId: collab.id,
              cedula: authCedula,
              photoUrl: authPhoto,
              photoFileId: authPhotoFileId,
            },
            missingPhotoAlert: missingPhoto,
            missingCedulaAlert: missingCedula,
          };
          modifiedAssets.set(updatedAsset.id, updatedAsset);
        }
      }
    }

    // Synchronize independent missing-data tasks per unique collaborator
    const syncSingleTaskType = (
      collab: CollaboratorRecord,
      collabAssets: LaptopAsset[],
      movementType: typeof MISSING_PHOTO_TASK_TYPE | typeof MISSING_CEDULA_TASK_TYPE,
      isMissing: boolean
    ) => {
      const dedupKey = buildCollaboratorTaskDedupKey(collab.id, movementType);
      const primaryAsset = [...collabAssets].sort(
        (a, b) => a.consecutiveNumber - b.consecutiveNumber
      )[0];
      const relatedAssetIds = collabAssets.map((a) => a.id).sort();
      const authCedula = isValidCedula(collab.cedula) ? normalizeCedula(collab.cedula) : '';
      const reasonLabel =
        movementType === MISSING_PHOTO_TASK_TYPE
          ? 'FALTA FOTO DEL ASOCIADO'
          : 'FALTA CÉDULA DEL ASOCIADO';

      const openMatches = allTasks.filter(
        (t) =>
          isOpenTaskStatus(t.status) &&
          t.movementType === movementType &&
          (t.dedupKey === dedupKey || t.collaboratorId === collab.id)
      );

      if (isMissing) {
        if (openMatches.length === 0) {
          const newTask: TaskItem = {
            id: generateId('tsk'),
            movementType,
            status: 'PENDIENTE',
            source: 'INVENTARIO',
            linkedSources: [
              {
                source: 'INVENTARIO',
                reference: primaryAsset ? `#${primaryAsset.consecutiveNumber}` : undefined,
                receivedAt: now,
              },
            ],
            collaboratorId: collab.id,
            assetId: primaryAsset?.id,
            relatedAssetIds,
            collaboratorName: collab.fullName,
            cedula: authCedula,
            consecutiveNumber: primaryAsset ? String(primaryAsset.consecutiveNumber) : '',
            serial: primaryAsset?.serial || '',
            photoUrl: collab.photoUrl || undefined,
            missingDataReason: reasonLabel,
            responsibleName: 'RRHH / Super Admin',
            responsibleRole: 'RRHH',
            observations: '',
            createdBy: actor,
            createdAt: now,
            updatedAt: now,
            dedupKey,
          };
          modifiedTasks.set(newTask.id, newTask);
        } else {
          // Keep the newest open task, sync fields, and collapse any accidental duplicates cleanly
          const [primaryTask, ...duplicates] = openMatches.sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt)
          );
          const prevRelated = (primaryTask.relatedAssetIds || []).slice().sort().join(',');
          const nextRelated = relatedAssetIds.join(',');
          const nextPhoto = collab.photoUrl || undefined;
          const nextConsec = primaryAsset ? String(primaryAsset.consecutiveNumber) : '';
          const nextSerial = primaryAsset?.serial || '';
          const nextAssetId = primaryAsset?.id;

          if (
            primaryTask.collaboratorId !== collab.id ||
            primaryTask.collaboratorName !== collab.fullName ||
            primaryTask.cedula !== authCedula ||
            primaryTask.photoUrl !== nextPhoto ||
            primaryTask.assetId !== nextAssetId ||
            primaryTask.consecutiveNumber !== nextConsec ||
            primaryTask.serial !== nextSerial ||
            prevRelated !== nextRelated ||
            primaryTask.dedupKey !== dedupKey ||
            primaryTask.missingDataReason !== reasonLabel
          ) {
            const updatedTask: TaskItem = {
              ...primaryTask,
              collaboratorId: collab.id,
              assetId: nextAssetId,
              relatedAssetIds,
              collaboratorName: collab.fullName,
              cedula: authCedula,
              consecutiveNumber: nextConsec,
              serial: nextSerial,
              photoUrl: nextPhoto,
              missingDataReason: reasonLabel,
              dedupKey,
              updatedAt: now,
            };
            modifiedTasks.set(updatedTask.id, updatedTask);
          }

          for (const dup of duplicates) {
            modifiedTasks.set(dup.id, {
              ...dup,
              status: 'DESCARTADA',
              discardReason: 'Fusionada con la tarea única del expediente del colaborador.',
              updatedAt: now,
            });
          }
        }
      } else {
        // Data is now valid: resolve any open task for this exact collaborator + missing-data type
        for (const t of openMatches) {
          modifiedTasks.set(t.id, {
            ...t,
            collaboratorId: collab.id,
            collaboratorName: collab.fullName,
            cedula: authCedula,
            photoUrl: collab.photoUrl || undefined,
            status: 'COMPLETADA',
            missingDataReason: '',
            completedBy: actor,
            completedAt: now,
            updatedAt: now,
          });
        }
      }
    };

    for (const [collabId, collabAssets] of assetsByCollabId.entries()) {
      const collab = collabById.get(collabId)!;
      const { missingPhoto, missingCedula } = evaluateCollaboratorMissingFlags(collab);
      syncSingleTaskType(collab, collabAssets, MISSING_PHOTO_TASK_TYPE, missingPhoto);
      syncSingleTaskType(collab, collabAssets, MISSING_CEDULA_TASK_TYPE, missingCedula);
    }

    const changed =
      modifiedCollabs.size > 0 || modifiedAssets.size > 0 || modifiedTasks.size > 0;

    if (changed) {
      await dbRunTransaction(['collaborators', 'assets', 'tasks'], (stores) => {
        for (const c of modifiedCollabs.values()) stores.collaborators.put(c);
        for (const a of modifiedAssets.values()) stores.assets.put(a);
        for (const t of modifiedTasks.values()) stores.tasks.put(t);
      });
      if (modifiedTasks.size > 0) emitTasksUpdated();
    }

    return { changed };
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

export interface DossierTargetInput {
  collaboratorId?: string;
  assetId?: string;
}

export interface ResolvedDossierTarget {
  collaborator: CollaboratorRecord;
  relatedAssets: LaptopAsset[];
  missingPhoto: boolean;
  missingCedula: boolean;
}

/**
 * Resolves a collaborator dossier and all active assigned laptops linked to it,
 * given either a collaboratorId or an assetId.
 */
export async function getCollaboratorDossierTarget(
  input: DossierTargetInput
): Promise<ResolvedDossierTarget | null> {
  const [allAssets, allCollaborators] = await Promise.all([
    dbGetAll<LaptopAsset>('assets'),
    dbGetAll<CollaboratorRecord>('collaborators'),
  ]);

  let collab: CollaboratorRecord | undefined;
  if (input.collaboratorId) {
    collab = allCollaborators.find((c) => c.id === input.collaboratorId);
  }

  let anchorAsset: LaptopAsset | undefined;
  if (input.assetId) {
    anchorAsset = allAssets.find((a) => a.id === input.assetId && !a.deletedAt);
    if (!collab && anchorAsset) {
      collab = findMatchingCollaborator(anchorAsset, allCollaborators);
    }
  }

  if (!collab && anchorAsset?.assignedUser) {
    // Ephemeral read view until a valid write persists the record
    const u = anchorAsset.assignedUser;
    const now = getNicaraguaTimestamp();
    collab = {
      id: u.collaboratorId || `temp::${anchorAsset.id}`,
      fullName: u.fullName,
      cedula: isValidCedula(u.cedula) ? normalizeCedula(u.cedula) : '',
      department: u.department || '',
      position: u.position || 'Operador',
      employmentStatus: 'ACTIVO',
      photoUrl: u.photoUrl,
      photoFileId: u.photoFileId,
      createdAt: now,
      updatedAt: now,
    };
  }

  if (!collab) return null;

  const relatedAssets = allAssets
    .filter((a) =>
      collab!.id.startsWith('temp::')
        ? a.id === anchorAsset?.id
        : assetBelongsToCollaborator(a, collab!)
    )
    .sort((a, b) => a.consecutiveNumber - b.consecutiveNumber);

  const { missingPhoto, missingCedula } = evaluateCollaboratorMissingFlags(collab);
  return { collaborator: collab, relatedAssets, missingPhoto, missingCedula };
}

async function resolveOrCreatePersistentCollaborator(
  input: DossierTargetInput,
  allCollaborators: CollaboratorRecord[],
  allAssets: LaptopAsset[],
  now: string
): Promise<CollaboratorRecord> {
  if (input.collaboratorId && !input.collaboratorId.startsWith('temp::')) {
    const byId = allCollaborators.find((c) => c.id === input.collaboratorId);
    if (byId) return byId;
  }

  if (input.assetId) {
    const asset = allAssets.find((a) => a.id === input.assetId && !a.deletedAt);
    if (asset && asset.assignedUser) {
      const matched = findMatchingCollaborator(asset, allCollaborators);
      if (matched) return matched;
      return {
        id: generateId('col'),
        fullName: asset.assignedUser.fullName.trim(),
        cedula: isValidCedula(asset.assignedUser.cedula)
          ? normalizeCedula(asset.assignedUser.cedula)
          : '',
        department: asset.assignedUser.department?.trim() || '',
        position: asset.assignedUser.position?.trim() || 'Operador',
        employmentStatus: 'ACTIVO',
        photoUrl: asset.assignedUser.photoUrl?.trim() || undefined,
        photoFileId: asset.assignedUser.photoFileId || undefined,
        createdAt: now,
        updatedAt: now,
      };
    }
  }

  throw new Error('No se encontró el expediente del colaborador asociado.');
}

/**
 * Validates and saves a collaborator's cedula atomically across:
 * - CollaboratorRecord (single source of truth)
 * - ALL assigned LaptopAssets for that collaborator
 * - Resolves ONLY the FALTA_CEDULA_ASOCIADO task (never touches FALTA_FOTO_ASOCIADO)
 * - Logs an audited CEDULA event with masked national ID
 */
export async function updateCollaboratorCedula(input: {
  collaboratorId?: string;
  assetId?: string;
  cedula: string;
}): Promise<{
  collaborator: CollaboratorRecord;
  updatedAssetsCount: number;
  resolvedTasksCount: number;
}> {
  if (!canManageCollaboratorCedula()) {
    throw new Error(
      'No tiene permisos para registrar o modificar la cédula de un colaborador. Esta acción requiere rol RRHH o Super Admin.'
    );
  }

  const check = validateStrictCedula(input.cedula);
  if (!check.valid) {
    throw new Error(check.error || 'Formato de cédula inválido.');
  }
  const formattedCedula = check.formatted;
  const actor = getCurrentActorSignature();
  const now = actor.timestamp;

  const [allCollaborators, allAssets, allTasks] = await Promise.all([
    dbGetAll<CollaboratorRecord>('collaborators'),
    dbGetAll<LaptopAsset>('assets'),
    dbGetAll<TaskItem>('tasks'),
  ]);

  const target = await resolveOrCreatePersistentCollaborator(
    input,
    allCollaborators,
    allAssets,
    now
  );

  // Prevent duplicate cedula across different collaborators
  const duplicate = allCollaborators.find(
    (c) =>
      c.id !== target.id &&
      isValidCedula(c.cedula) &&
      normalizeCedula(c.cedula) === formattedCedula
  );
  if (duplicate) {
    throw new Error(
      `La cédula ingresada ya está registrada en el expediente de "${duplicate.fullName}". No se permiten duplicados.`
    );
  }

  const hadPreviousCedula = isValidCedula(target.cedula);
  const updatedCollab: CollaboratorRecord = {
    ...target,
    cedula: formattedCedula,
    updatedAt: now,
  };

  // Update ALL assigned laptops linked to this collaborator
  const linkedAssets = allAssets.filter((a) => assetBelongsToCollaborator(a, target));
  const updatedAssets: LaptopAsset[] = linkedAssets.map((asset) => {
    const nextPhotoMissing = !updatedCollab.photoUrl?.trim();
    return {
      ...asset,
      assignedUser: {
        ...asset.assignedUser!,
        collaboratorId: updatedCollab.id,
        cedula: formattedCedula,
        photoUrl: updatedCollab.photoUrl?.trim() || asset.assignedUser?.photoUrl,
        photoFileId: updatedCollab.photoFileId || asset.assignedUser?.photoFileId,
      },
      missingCedulaAlert: false,
      missingPhotoAlert: nextPhotoMissing,
      updatedAt: now,
    };
  });

  // Resolve ONLY FALTA_CEDULA_ASOCIADO task(s) for this collaborator
  const cedulaDedupKey = buildCollaboratorTaskDedupKey(
    updatedCollab.id,
    MISSING_CEDULA_TASK_TYPE
  );
  const photoDedupKey = buildCollaboratorTaskDedupKey(
    updatedCollab.id,
    MISSING_PHOTO_TASK_TYPE
  );
  const updatedTasks: TaskItem[] = [];
  let resolvedTasksCount = 0;

  for (const t of allTasks) {
    if (!isOpenTaskStatus(t.status)) continue;
    const belongsToCollab =
      t.collaboratorId === updatedCollab.id ||
      t.dedupKey === cedulaDedupKey ||
      t.dedupKey === photoDedupKey;

    if (!belongsToCollab) continue;

    if (t.movementType === MISSING_CEDULA_TASK_TYPE) {
      resolvedTasksCount++;
      updatedTasks.push({
        ...t,
        collaboratorId: updatedCollab.id,
        collaboratorName: updatedCollab.fullName,
        cedula: formattedCedula,
        status: 'COMPLETADA',
        missingDataReason: '',
        completedBy: actor,
        completedAt: now,
        responsibleName: actor.fullName,
        responsibleRole: actor.role,
        updatedAt: now,
      });
    } else if (t.movementType === MISSING_PHOTO_TASK_TYPE) {
      // Keep photo task OPEN, only refresh its linked cedula display
      updatedTasks.push({
        ...t,
        collaboratorId: updatedCollab.id,
        collaboratorName: updatedCollab.fullName,
        cedula: formattedCedula,
        updatedAt: now,
      });
    }
  }

  const primaryAsset = [...updatedAssets].sort(
    (a, b) => a.consecutiveNumber - b.consecutiveNumber
  )[0];
  const masked = maskCedulaForAudit(formattedCedula);
  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: primaryAsset?.id || '__SYSTEM__',
    assetSerial: primaryAsset?.serial,
    assetConsecutive: primaryAsset?.consecutiveNumber,
    eventType: 'CEDULA',
    description: `Cédula ${hadPreviousCedula ? 'actualizada' : 'registrada'} en expediente de ${updatedCollab.fullName} (${masked}). Alerta FALTA CÉDULA resuelta. Equipos sincronizados: ${updatedAssets.length}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
    isSilentEdit: false,
    metadata: {
      collaboratorId: updatedCollab.id,
      collaboratorName: updatedCollab.fullName,
      maskedCedula: masked,
      field: 'cedula',
      updatedAssetsCount: updatedAssets.length,
      resolvedTasksCount,
      outcome: 'EXITO',
    },
  };

  await dbRunTransaction(['collaborators', 'assets', 'tasks', 'history'], (stores) => {
    stores.collaborators.put(updatedCollab);
    for (const a of updatedAssets) stores.assets.put(a);
    for (const t of updatedTasks) stores.tasks.put(t);
    stores.history.put(evt);
  });

  emitTasksUpdated();

  return {
    collaborator: updatedCollab,
    updatedAssetsCount: updatedAssets.length,
    resolvedTasksCount,
  };
}

/**
 * Validates and persists a collaborator's photograph in IndexedDB FIRST, then atomically updates:
 * - CollaboratorRecord (single source of truth)
 * - ALL assigned LaptopAssets for that collaborator
 * - Resolves ONLY the FALTA_FOTO_ASOCIADO task (never touches FALTA_CEDULA_ASOCIADO)
 * - Logs an audited FOTOGRAFIA event (without base64 payload)
 */
export async function updateCollaboratorPhoto(input: {
  collaboratorId?: string;
  assetId?: string;
  file: File;
}): Promise<{
  collaborator: CollaboratorRecord;
  updatedAssetsCount: number;
  resolvedTasksCount: number;
}> {
  if (!canManageCollaboratorPhoto()) {
    throw new Error(
      'No tiene permisos para cargar o modificar fotografías del colaborador. Esta acción requiere rol RRHH o Super Admin.'
    );
  }

  const check = isValidImageFile(input.file);
  if (!check.valid) {
    throw new Error(check.error || 'Archivo de imagen no válido.');
  }

  const actor = getCurrentActorSignature();
  const now = actor.timestamp;

  const [allCollaborators, allAssets, allTasks] = await Promise.all([
    dbGetAll<CollaboratorRecord>('collaborators'),
    dbGetAll<LaptopAsset>('assets'),
    dbGetAll<TaskItem>('tasks'),
  ]);

  const target = await resolveOrCreatePersistentCollaborator(
    input,
    allCollaborators,
    allAssets,
    now
  );

  // Persist image file to IndexedDB FIRST. If this fails, previous photo, indicator, and task stay untouched.
  const stored = await saveImageFile(input.file, actor.fullName);

  const hadPreviousPhoto = Boolean(target.photoUrl?.trim());
  const updatedCollab: CollaboratorRecord = {
    ...target,
    photoUrl: stored.dataUrl,
    photoFileId: stored.id,
    updatedAt: now,
  };

  // Update ALL assigned laptops linked to this collaborator
  const linkedAssets = allAssets.filter((a) => assetBelongsToCollaborator(a, target));
  const authCedula = isValidCedula(updatedCollab.cedula)
    ? normalizeCedula(updatedCollab.cedula)
    : '';
  const updatedAssets: LaptopAsset[] = linkedAssets.map((asset) => ({
    ...asset,
    assignedUser: {
      ...asset.assignedUser!,
      collaboratorId: updatedCollab.id,
      cedula: authCedula,
      photoUrl: stored.dataUrl,
      photoFileId: stored.id,
    },
    missingPhotoAlert: false,
    missingCedulaAlert: !authCedula,
    updatedAt: now,
  }));

  // Resolve ONLY FALTA_FOTO_ASOCIADO task(s) for this collaborator
  const photoDedupKey = buildCollaboratorTaskDedupKey(
    updatedCollab.id,
    MISSING_PHOTO_TASK_TYPE
  );
  const cedulaDedupKey = buildCollaboratorTaskDedupKey(
    updatedCollab.id,
    MISSING_CEDULA_TASK_TYPE
  );
  const updatedTasks: TaskItem[] = [];
  let resolvedTasksCount = 0;

  for (const t of allTasks) {
    if (!isOpenTaskStatus(t.status)) continue;
    const belongsToCollab =
      t.collaboratorId === updatedCollab.id ||
      t.dedupKey === photoDedupKey ||
      t.dedupKey === cedulaDedupKey;

    if (!belongsToCollab) continue;

    if (t.movementType === MISSING_PHOTO_TASK_TYPE) {
      resolvedTasksCount++;
      updatedTasks.push({
        ...t,
        collaboratorId: updatedCollab.id,
        collaboratorName: updatedCollab.fullName,
        cedula: authCedula,
        photoUrl: stored.dataUrl,
        status: 'COMPLETADA',
        missingDataReason: '',
        completedBy: actor,
        completedAt: now,
        responsibleName: actor.fullName,
        responsibleRole: actor.role,
        updatedAt: now,
      });
    } else if (t.movementType === MISSING_CEDULA_TASK_TYPE) {
      // Keep cedula task OPEN, only refresh linked photo thumbnail
      updatedTasks.push({
        ...t,
        collaboratorId: updatedCollab.id,
        collaboratorName: updatedCollab.fullName,
        photoUrl: stored.dataUrl,
        updatedAt: now,
      });
    }
  }

  const primaryAsset = [...updatedAssets].sort(
    (a, b) => a.consecutiveNumber - b.consecutiveNumber
  )[0];
  const evt: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: primaryAsset?.id || '__SYSTEM__',
    assetSerial: primaryAsset?.serial,
    assetConsecutive: primaryAsset?.consecutiveNumber,
    eventType: 'FOTOGRAFIA',
    description: `Fotografía ${hadPreviousPhoto ? 'actualizada' : 'guardada automáticamente'} en expediente de ${updatedCollab.fullName}. Alerta FALTA FOTO resuelta. Equipos sincronizados: ${updatedAssets.length}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
    isSilentEdit: false,
    metadata: {
      collaboratorId: updatedCollab.id,
      collaboratorName: updatedCollab.fullName,
      fileId: stored.id,
      fileName: stored.fileName,
      mimeType: stored.mimeType,
      size: stored.size,
      field: 'photoUrl',
      updatedAssetsCount: updatedAssets.length,
      resolvedTasksCount,
      outcome: 'EXITO',
    },
  };

  await dbRunTransaction(['collaborators', 'assets', 'tasks', 'history'], (stores) => {
    stores.collaborators.put(updatedCollab);
    for (const a of updatedAssets) stores.assets.put(a);
    for (const t of updatedTasks) stores.tasks.put(t);
    stores.history.put(evt);
  });

  emitTasksUpdated();

  return {
    collaborator: updatedCollab,
    updatedAssetsCount: updatedAssets.length,
    resolvedTasksCount,
  };
}
