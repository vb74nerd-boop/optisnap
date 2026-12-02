/**
 * video.ts — facciata dei video per il modulo Ispeziona (API richiesta da
 * inspect.ts e InspectorView), costruita sopra il motore MP4/MOV (mp4.ts).
 *
 * Lettura: readXmpFromMp4 (atomo "xml " in moov/udta/meta) e readMp4Tags
 * (tag iTunes ©nam/©ART/©des… e stile Apple "mdta"). Le chiavi dei tag
 * seguono i nomi dei campi Ispeziona: "artist" per il creatore.
 *
 * Scrittura: writeVideoMeta scrive i tag del contenitore e il pacchetto XMP
 * (che sostituisce sempre quello esistente), riallineando le tabelle
 * stco/co64 quando la dimensione di moov cambia.
 */
import { embedXmpInMp4, readMp4 } from "./mp4";

/** MIME video accettati dal flusso Ispeziona (MP4, MOV, M4V). */
export const VIDEO_TYPES = new Set(["video/mp4", "video/quicktime", "video/x-m4v"]);

/** Attributo accept del selettore file: immagini JPG/PNG e i tre contenitori video. */
export const VIDEO_ACCEPT =
  "image/jpeg,image/png,video/mp4,video/quicktime,video/x-m4v,.jpg,.jpeg,.png,.mp4,.mov,.m4v";

/** Estensione del contenitore a partire dal MIME (mp4 | mov | m4v). */
export function extForVideoMime(mime: string): string {
  if (mime.includes("quicktime")) return "mov";
  if (mime.includes("m4v")) return "m4v";
  return "mp4";
}

export function isVideoMime(mime: string): boolean {
  return mime.startsWith("video/") || VIDEO_TYPES.has(mime);
}

/** Estrae il pacchetto XMP dal contenitore MP4/MOV (null se assente). */
export function readXmpFromMp4(bytes: Uint8Array): string | null {
  try {
    return readMp4(bytes).xmp;
  } catch {
    return null;
  }
}

/**
 * Legge i tag del contenitore con le chiavi dei campi Ispeziona
 * (title, description, artist, copyright, keywords, date, comment, software).
 */
export function readMp4Tags(bytes: Uint8Array): Record<string, string> {
  try {
    const info = readMp4(bytes);
    if (!info.ok) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(info.tags)) {
      out[key === "creator" ? "artist" : key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export interface VideoWriteResult {
  bytes: Uint8Array;
  ok: boolean;
  reason?: string;
}

/**
 * Scrive i tag del contenitore (chiavi Ispeziona: "artist" → ©ART /
 * com.apple.quicktime.artist) e il pacchetto XMP nel file MP4/MOV.
 */
export function writeVideoMeta(input: Uint8Array, tags: Record<string, string>, xmp: string): VideoWriteResult {
  const mp4Tags: Record<string, string> = {};
  for (const [key, value] of Object.entries(tags)) {
    mp4Tags[key === "artist" ? "creator" : key] = value;
  }
  return embedXmpInMp4(input, xmp, mp4Tags);
}
