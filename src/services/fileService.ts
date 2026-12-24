import type { StoredFileRecord } from '../types';
import { getNicaraguaTimestamp } from './clockService';
import { generateId } from './cryptoService';
import { dbDelete, dbGetAll, dbGetById, dbPut } from './db/indexedDbRepository';
import { isSuperAdmin } from './authService';
import { isValidImageFile } from './validationService';

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer el archivo seleccionado.'));
      }
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

export async function saveImageFile(
  file: File,
  uploadedBy: string
): Promise<StoredFileRecord> {
  const validation = isValidImageFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Archivo de imagen inválido.');
  }
  const dataUrl = await readFileAsDataUrl(file);
  const record: StoredFileRecord = {
    id: generateId('file'),
    fileName: file.name || `imagen_${Date.now()}.png`,
    mimeType: file.type,
    size: file.size,
    dataUrl,
    uploadedAt: getNicaraguaTimestamp(),
    uploadedBy,
  };
  await dbPut('files', record);
  return record;
}

export async function saveDocumentFile(
  file: File,
  uploadedBy: string
): Promise<StoredFileRecord> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('El documento supera el tamaño máximo permitido para almacenamiento local (15 MB).');
  }
  const dataUrl = await readFileAsDataUrl(file);
  const record: StoredFileRecord = {
    id: generateId('doc'),
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    dataUrl,
    uploadedAt: getNicaraguaTimestamp(),
    uploadedBy,
  };
  await dbPut('files', record);
  return record;
}

export async function getStoredFile(fileId: string): Promise<StoredFileRecord | undefined> {
  return dbGetById<StoredFileRecord>('files', fileId);
}

export async function getAllStoredFiles(): Promise<StoredFileRecord[]> {
  return dbGetAll<StoredFileRecord>('files');
}

export async function deleteStoredFile(fileId: string): Promise<void> {
  if (!isSuperAdmin()) {
    throw new Error('Solo el Super Admin puede eliminar archivos almacenados.');
  }
  await dbDelete('files', fileId);
}
