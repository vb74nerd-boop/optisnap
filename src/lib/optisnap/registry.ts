/**
 * registry.ts — registro degli originali OptiSnap.
 *
 * Ogni volta che un file viene salvato in libreria ("Salva in libreria"),
 * l'app registra l'identificativo scritto nell'XMP (optisnap:RecordId) e
 * l'hash SHA-256 del file esportato. Ispeziona ricalcola l'hash del file
 * aperto: se coincide l'originale è intatto ("originale"), se differisce il
 * file è stato alterato dopo la registrazione ("modificato") e i metadati
 * originali possono essere ripristinati dal registro.
 *
 * L'archivio vive in IndexedDB, nello stesso database "optisnap" della
 * libreria foto, in uno store separato "registry" (creato dalla versione 2
 * del database in db.ts).
 */
import { REGISTRY_STORE, withStore } from "./db";
import type { IntegrityReport, RegistryRecord } from "./registry-types";
import type { PhotoMeta } from "./types";

/** SHA-256 esadecimale dei byte (Web Crypto, disponibile nel browser). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Aggiunge o aggiorna un record del registro. */
export async function registerRecord(record: RegistryRecord): Promise<void> {
  await withStore(REGISTRY_STORE, "readwrite", (s) => s.put(record) as unknown as IDBRequest<unknown>);
}

/** Recupera un record dal registro (undefined se assente). */
export async function getRegistryRecord(recordId: string): Promise<RegistryRecord | undefined> {
  return withStore<RegistryRecord | undefined>(
    REGISTRY_STORE,
    "readonly",
    (s) => s.get(recordId) as IDBRequest<RegistryRecord | undefined>
  );
}

/**
 * Verifica l'integrità del file: confronta l'hash dei byte con quello
 * registrato per recordId. Senza identificativo (o senza record) l'esito è
 * "sconosciuto": il file non è tracciato, non che sia alterato.
 */
export async function verifyIntegrity(bytes: Uint8Array, recordId: string | null): Promise<IntegrityReport> {
  const hash = await sha256Hex(bytes);
  if (!recordId) return { status: "sconosciuto", hash };
  const rec = await getRegistryRecord(recordId).catch(() => undefined);
  if (!rec) return { status: "sconosciuto", recordId, hash };
  return { status: rec.hash === hash ? "originale" : "modificato", recordId, hash };
}

/** Metadati originali del record, per il ripristino in Ispeziona. */
export async function originalMetaOf(recordId: string): Promise<PhotoMeta | null> {
  const rec = await getRegistryRecord(recordId).catch(() => undefined);
  return rec ? rec.meta : null;
}
