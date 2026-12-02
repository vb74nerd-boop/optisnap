import type { PhotoMeta } from "./types";

/** Esito del confronto tra il file analizzato e l'originale registrato. */
export type IntegrityStatus = "originale" | "modificato" | "sconosciuto";

export interface IntegrityReport {
  status: IntegrityStatus;
  /** identificativo di registro usato per la verifica, se presente nell'XMP */
  recordId?: string;
  /** SHA-256 dei byte analizzati */
  hash?: string;
}

/** Record del registro degli originali, salvato in IndexedDB (store "registry"). */
export interface RegistryRecord {
  /** identificativo scritto nell'XMP come optisnap:RecordId */
  recordId: string;
  /** forma breve mostrata nell'interfaccia */
  shortId?: string;
  /** SHA-256 del file originale registrato */
  hash: string;
  /** metadati completi dell'originale (per il ripristino in Ispeziona) */
  meta: PhotoMeta;
  filename: string;
  createdAt: number;
}
