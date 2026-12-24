const DB_NAME = 'inventario_cc_global_db';
const DB_VERSION = 3;

export type StoreName =
  | 'assets'
  | 'history'
  | 'users'
  | 'sessions'
  | 'collaborators'
  | 'loans'
  | 'warranties'
  | 'maintenance'
  | 'incidents'
  | 'teleworkHistory'
  | 'leaderHistory'
  | 'documents'
  | 'labelLogs'
  | 'physicalCounts'
  | 'physicalAudits'
  | 'tasks'
  | 'files'
  | 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('No se pudo abrir la base de datos IndexedDB.'));
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains('assets')) {
        const store = db.createObjectStore('assets', { keyPath: 'id' });
        store.createIndex('serial', 'serial', { unique: false });
        store.createIndex('consecutiveNumber', 'consecutiveNumber', { unique: false });
        store.createIndex('primaryStatus', 'primaryStatus', { unique: false });
      }

      if (!db.objectStoreNames.contains('history')) {
        const store = db.createObjectStore('history', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }

      if (!db.objectStoreNames.contains('users')) {
        const store = db.createObjectStore('users', { keyPath: 'id' });
        store.createIndex('username', 'username', { unique: true });
      }

      if (!db.objectStoreNames.contains('sessions')) {
        db.createObjectStore('sessions', { keyPath: 'token' });
      }

      if (!db.objectStoreNames.contains('collaborators')) {
        const store = db.createObjectStore('collaborators', { keyPath: 'id' });
        store.createIndex('cedula', 'cedula', { unique: false });
      }

      if (!db.objectStoreNames.contains('loans')) {
        const store = db.createObjectStore('loans', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
        store.createIndex('status', 'status', { unique: false });
      }

      if (!db.objectStoreNames.contains('warranties')) {
        const store = db.createObjectStore('warranties', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
      }

      if (!db.objectStoreNames.contains('maintenance')) {
        const store = db.createObjectStore('maintenance', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
      }

      if (!db.objectStoreNames.contains('incidents')) {
        const store = db.createObjectStore('incidents', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
      }

      if (!db.objectStoreNames.contains('teleworkHistory')) {
        const store = db.createObjectStore('teleworkHistory', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
      }

      if (!db.objectStoreNames.contains('leaderHistory')) {
        const store = db.createObjectStore('leaderHistory', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
      }

      if (!db.objectStoreNames.contains('documents')) {
        const store = db.createObjectStore('documents', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
      }

      if (!db.objectStoreNames.contains('labelLogs')) {
        const store = db.createObjectStore('labelLogs', { keyPath: 'id' });
        store.createIndex('assetId', 'assetId', { unique: false });
      }

      if (!db.objectStoreNames.contains('physicalCounts')) {
        db.createObjectStore('physicalCounts', { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains('physicalAudits')) {
        db.createObjectStore('physicalAudits', { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains('tasks')) {
        const store = db.createObjectStore('tasks', { keyPath: 'id' });
        store.createIndex('serial', 'serial', { unique: false });
        store.createIndex('status', 'status', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files', { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
  });

  return dbPromise;
}

export async function dbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function dbGetById<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDatabase();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function dbGetByIndex<T>(
  storeName: StoreName,
  indexName: string,
  value: IDBValidKey
): Promise<T[]> {
  const db = await openDatabase();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const index = store.index(indexName);
    const req = index.getAll(value);
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function dbPut<T>(storeName: StoreName, record: T): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error);
  });
}

export async function dbPutMany<T>(storeName: StoreName, records: T[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const record of records) {
      store.put(record);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transacción abortada.'));
  });
}

export async function dbDelete(storeName: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function dbClear(storeName: StoreName): Promise<void> {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function dbRunTransaction(
  storeNames: StoreName[],
  work: (stores: Record<StoreName, IDBObjectStore>) => void
): Promise<void> {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeNames, 'readwrite');
    const map = {} as Record<StoreName, IDBObjectStore>;
    for (const name of storeNames) {
      map[name] = tx.objectStore(name);
    }
    try {
      work(map);
    } catch (err) {
      tx.abort();
      reject(err);
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Operación abortada.'));
  });
}

export async function dbGetMeta<T>(key: string): Promise<T | undefined> {
  const record = await dbGetById<{ key: string; value: T }>('meta', key);
  return record?.value;
}

export async function dbSetMeta<T>(key: string, value: T): Promise<void> {
  await dbPut('meta', { key, value });
}
