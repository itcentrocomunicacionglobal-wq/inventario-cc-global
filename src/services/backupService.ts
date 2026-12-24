import type { InventoryHistoryEvent } from '../types';
import { getCurrentActorSignature, hasRole, isSuperAdmin } from './authService';
import { getNicaraguaDateStamp, getNicaraguaTimestamp } from './clockService';
import { generateId } from './cryptoService';
import {
  dbClear,
  dbGetAll,
  dbPut,
  dbPutMany,
  type StoreName,
} from './db/indexedDbRepository';

const BACKUP_STORES: StoreName[] = [
  'assets',
  'history',
  'collaborators',
  'loans',
  'warranties',
  'maintenance',
  'incidents',
  'teleworkHistory',
  'leaderHistory',
  'documents',
  'labelLogs',
  'physicalCounts',
  'physicalAudits',
  'tasks',
];

export interface BackupPayload {
  backupId: string;
  schemaVersion: string;
  appVersion: string;
  createdAt: string;
  createdBy: string;
  counts: Record<string, number>;
  data: Record<string, unknown[]>;
}

export async function generateBackupFile(): Promise<{ fileName: string; payload: BackupPayload }> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('No tiene permisos para generar respaldos.');
  }

  const actor = getCurrentActorSignature();
  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};

  for (const store of BACKUP_STORES) {
    const records = await dbGetAll<unknown>(store);
    data[store] = records;
    counts[store] = records.length;
  }

  const payload: BackupPayload = {
    backupId: generateId('bkp'),
    schemaVersion: '2.0',
    appVersion: '1.0.0',
    createdAt: getNicaraguaTimestamp(),
    createdBy: `${actor.fullName} (${actor.username})`,
    counts,
    data,
  };

  const fileName = `Respaldo_CC_Global_${getNicaraguaDateStamp()}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);

  await dbPut('history', {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'RESPALDO',
    description: `Respaldo local generado: ${fileName} (${counts.assets || 0} equipos, ${counts.history || 0} eventos). Sin contraseñas ni tokens.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
  } satisfies InventoryHistoryEvent);

  return { fileName, payload };
}

function escapeSqlString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

export async function generateSqlBackupFile(): Promise<{ fileName: string; counts: Record<string, number> }> {
  if (!hasRole(['SUPER_ADMIN', 'IT'])) {
    throw new Error('No tiene permisos para generar respaldos.');
  }

  const actor = getCurrentActorSignature();
  const createdAt = getNicaraguaTimestamp();
  const counts: Record<string, number> = {};
  const lines: string[] = [
    '-- INVENTARIO CC-GLOBAL — Respaldo SQL (compatible con MySQL 8 / MariaDB)',
    `-- Generado: ${createdAt} (America/Managua)`,
    `-- Operador: ${actor.fullName} (${actor.username})`,
    '-- Nota: no incluye contraseñas, sales ni tokens de sesión.',
    'SET NAMES utf8mb4;',
    'START TRANSACTION;',
    '',
  ];

  for (const store of BACKUP_STORES) {
    const records = await dbGetAll<Record<string, unknown>>(store);
    counts[store] = records.length;
    const tableName = `ccglobal_${store}`;

    lines.push(`CREATE TABLE IF NOT EXISTS \`${tableName}\` (`);
    lines.push('  `id` VARCHAR(128) NOT NULL,');
    lines.push('  `payload` JSON NOT NULL,');
    lines.push('  `updated_at` VARCHAR(64) NULL,');
    lines.push('  PRIMARY KEY (`id`)');
    lines.push(') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;');

    for (const rec of records) {
      const id = String(rec.id || generateId(store.slice(0, 3)));
      const updatedAt = rec.updatedAt || rec.timestamp || rec.createdAt || null;
      const jsonStr = escapeSqlString(JSON.stringify(rec));
      const updatedSql = updatedAt ? `'${escapeSqlString(String(updatedAt))}'` : 'NULL';
      lines.push(
        `INSERT INTO \`${tableName}\` (\`id\`, \`payload\`, \`updated_at\`) VALUES ('${escapeSqlString(id)}', '${jsonStr}', ${updatedSql}) ON DUPLICATE KEY UPDATE \`payload\` = VALUES(\`payload\`), \`updated_at\` = VALUES(\`updated_at\`);`
      );
    }

    lines.push('');
  }

  lines.push('COMMIT;');

  const fileName = `Respaldo_CC_Global_${getNicaraguaDateStamp()}.sql`;
  const blob = new Blob([lines.join('\n')], { type: 'application/sql;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);

  await dbPut('history', {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'RESPALDO',
    description: `Respaldo SQL generado: ${fileName} (${counts.assets || 0} equipos, ${counts.tasks || 0} tareas, ${counts.history || 0} eventos). Sin contraseñas ni tokens.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
  } satisfies InventoryHistoryEvent);

  return { fileName, counts };
}

export async function parseAndValidateBackupFile(file: File): Promise<BackupPayload> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }

  const obj = parsed as Partial<BackupPayload>;
  if (!obj.backupId || !obj.schemaVersion || !obj.data || typeof obj.data !== 'object') {
    throw new Error('Estructura de respaldo inválida o incompleta.');
  }

  if (!Array.isArray(obj.data.assets)) {
    throw new Error('El respaldo no contiene la colección de equipos (assets).');
  }

  const counts: Record<string, number> = {};
  for (const store of BACKUP_STORES) {
    counts[store] = Array.isArray(obj.data[store]) ? obj.data[store]!.length : 0;
  }

  return {
    backupId: obj.backupId,
    schemaVersion: obj.schemaVersion,
    appVersion: obj.appVersion || '1.0.0',
    createdAt: obj.createdAt || '',
    createdBy: obj.createdBy || 'Desconocido',
    counts,
    data: obj.data,
  };
}

export async function restoreBackupPayload(payload: BackupPayload): Promise<void> {
  if (!isSuperAdmin()) {
    throw new Error('Solo el Super Admin puede restaurar un respaldo completo.');
  }

  const actor = getCurrentActorSignature();

  for (const store of BACKUP_STORES) {
    const records = payload.data[store];
    if (Array.isArray(records)) {
      await dbClear(store);
      if (records.length > 0) {
        await dbPutMany(store, records);
      }
    }
  }

  await dbPut('history', {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'RESPALDO',
    description: `Respaldo ${payload.backupId} restaurado (esquema v${payload.schemaVersion}, ${payload.counts.assets || 0} equipos).`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
  } satisfies InventoryHistoryEvent);
}
