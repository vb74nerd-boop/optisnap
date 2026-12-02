import type { SavedPhoto } from "./types";
import type { RegistryRecord } from "./registry-types";

const DB_NAME = "optisnap";
const STORE = "photos";
/** Store del registro degli originali (Ispeziona: integrità e ripristino). */
export const REGISTRY_STORE = "registry";
/** v2: aggiunge lo store "registry" accanto a "photos" (upgrade senza perdita di dati). */
const VERSION = 2;

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
      if (!db.objectStoreNames.contains(REGISTRY_STORE)) {
        db.createObjectStore(REGISTRY_STORE, { keyPath: "recordId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        t.oncomplete = () => db.close();
      })
  );
}

/** Transazione generica su uno store arbitrario dello stesso database (usata dal registro). */
export function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(storeName, mode);
        const req = fn(t.objectStore(storeName));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        t.oncomplete = () => db.close();
      })
  );
}

export async function savePhoto(photo: SavedPhoto): Promise<void> {
  await tx("readwrite", (s) => s.put(photo) as IDBRequest);
}

export async function listPhotos(): Promise<SavedPhoto[]> {
  const all = await tx<SavedPhoto[]>("readonly", (s) => s.getAll() as IDBRequest<SavedPhoto[]>);
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getPhoto(id: string): Promise<SavedPhoto | undefined> {
  return tx<SavedPhoto | undefined>("readonly", (s) => s.get(id) as IDBRequest<SavedPhoto | undefined>);
}

export async function deletePhoto(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id) as unknown as IDBRequest<undefined>);
}

/** Record del registro degli originali per identificativo (undefined se assente). */
export async function getRecord(recordId: string): Promise<RegistryRecord | undefined> {
  return withStore<RegistryRecord | undefined>(
    REGISTRY_STORE,
    "readonly",
    (s) => s.get(recordId) as IDBRequest<RegistryRecord | undefined>
  );
}

export interface CleanupReport {
  removed: number;
  ids: string[];
}

export async function runCleanup(keepDays: number): Promise<CleanupReport> {
  if (keepDays <= 0) return { removed: 0, ids: [] };
  const photos = await listPhotos();
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  const stale = photos.filter((p) => !p.keep && p.createdAt < cutoff);
  for (const p of stale) await deletePhoto(p.id);
  return { removed: stale.length, ids: stale.map((p) => p.id) };
}
