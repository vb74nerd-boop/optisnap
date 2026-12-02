/**
 * Modulo 3 — Lettura dei metadati incorporati per la schermata "Ispeziona file".
 *
 * Immagini: XMP (con campi IPTC Core) letto da JPEG APP1 / PNG iTXt / WebP,
 * più EXIF (APP1 TIFF: descrizione, artista, copyright, XPKeywords, data,
 * fotocamera, GPS) e IPTC-IIM (APP13 8BIM: titolo, caption, parole chiave,
 * autore, copyright, città). Le tre fonti vengono fuse con priorità
 * XMP > IPTC > EXIF, così anche una foto originale di fotocamera — che non
 * ha XMP — mostra i suoi metadati e li rende modificabili.
 *
 * Video: tag del contenitore MP4/MOV (atomi iTunes ©nam, ©ART, desc…) + XMP
 * nel gestore mdta. I campi che la galleria del telefono non mostra (IPTC e
 * XMP) sono marcati, così l'utente sa che esistono anche se non li vede
 * altrove. La riscrittura usa le stesse funzioni di embed dell'export.
 */
import { readXmpFromBytes } from "./embed";
import { readXmpFromMp4, readMp4Tags } from "./video";
import type { ChannelBlock, MediaKind, PhotoMeta } from "./types";

export interface InspectedFields {
  kind: MediaKind;
  title: string;
  description: string;
  creator: string;
  copyright: string;
  keywords: string[];
  location: string;
  email: string;
  phone: string;
  website: string;
  /** metadati tecnici, sola lettura */
  technical: {
    container: string;
    hasXmp: boolean;
    hasIptcContact: boolean;
    hasExif: boolean;
    tagsFound: string[];
    dimensions?: string;
    codecInfo?: string;
    cameraInfo?: string;
    capturedAt?: string;
    gps?: string;
  };
  /* --- patch: registro e canali --- */
  recordId?: string;
  shortId?: string;
  typology?: string;
  refUrl?: string;
  role?: string;
  channelsFound: ChannelBlock[];
}

function tagOnce(xmp: string, tag: string): string {
  const m = xmp.match(new RegExp(`(?:<${tag}>(?:<rdf:Alt><rdf:li[^>]*>|<rdf:Seq><rdf:li>)?)([\\s\\S]*?)(?:</rdf:li></rdf:(?:Alt|Seq)>)?</${tag}>`, "i"));
  if (m) {
    return m[1]
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .trim();
  }
  return "";
}

function tagList(xmp: string, tag: string): string[] {
  const block = xmp.match(new RegExp(`<${tag}><rdf:Bag>([\\s\\S]*?)</rdf:Bag></${tag}>`, "i"));
  if (!block) return [];
  return [...block[1].matchAll(/<rdf:li>([\\s\\S]*?)<\/rdf:li>/g)]
    .map((m) => m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim())
    .filter(Boolean);
}


/** Blocchi canale dall'XMP patch (rdf:Seq con parseType Resource). */
function parseChannels(xmp: string): ChannelBlock[] {
  const out: ChannelBlock[] = [];
  const block = xmp.match(/<optisnap:Channels><rdf:Seq>([\\s\\S]*?)<\/rdf:Seq><\/optisnap:Channels>/i);
  if (!block) return out;
  for (const li of block[1].matchAll(/<rdf:li rdf:parseType="Resource">([\\s\\S]*?)<\/rdf:li>/g)) {
    const seg = li[1];
    const chan = tagOnce(seg, "optisnap:channel");
    if (!chan) continue;
    const tags = tagOnce(seg, "optisnap:hashtags")
      .split(/\s+/)
      .map((t) => t.replace(/^#/, ""))
      .filter(Boolean);
    out.push({
      channel: chan as ChannelBlock["channel"],
      name: tagOnce(seg, "optisnap:channelName"),
      caption: tagOnce(seg, "optisnap:caption"),
      hashtags: tags,
      altText: tagOnce(seg, "optisnap:altText"),
      format: tagOnce(seg, "optisnap:suggestedFormat"),
      note: tagOnce(seg, "optisnap:note") || undefined,
    });
  }
  return out;
}

export interface XmpFields {
  title: string;
  description: string;
  creator: string;
  copyright: string;
  keywords: string[];
  location: string;
  email: string;
  phone: string;
  website: string;
  hasIptcContact: boolean;
  recordId?: string;
  shortId?: string;
  typology?: string;
  refUrl?: string;
  role?: string;
  channelsFound: ChannelBlock[];
}

export function parseXmpFields(xmp: string): XmpFields {
  // i campi di contatto IPTC sono elementi (non attributi) nel nostro pacchetto
  const email = tagOnce(xmp, "Iptc4xmpCore:CiEmailWork");
  const phone = tagOnce(xmp, "Iptc4xmpCore:CiTelWork");
  const website = tagOnce(xmp, "Iptc4xmpCore:CiUrlWork");
  const addr = tagOnce(xmp, "Iptc4xmpCore:CiAdrExtadr");
  return {
    title: tagOnce(xmp, "dc:title") || tagOnce(xmp, "photoshop:Headline"),
    description: tagOnce(xmp, "dc:description"),
    creator: tagOnce(xmp, "dc:creator"),
    copyright: tagOnce(xmp, "dc:rights") || tagOnce(xmp, "xmpRights:UsageTerms"),
    keywords: tagList(xmp, "dc:subject"),
    location: tagOnce(xmp, "photoshop:City") || addr,
    email,
    phone,
    website,
    hasIptcContact: !!(email || phone || website),
    recordId: tagOnce(xmp, "optisnap:RecordId") || undefined,
    shortId: tagOnce(xmp, "optisnap:ShortId") || undefined,
    typology: tagOnce(xmp, "optisnap:Typology") || undefined,
    refUrl: tagOnce(xmp, "optisnap:RefUrl") || undefined,
    role: tagOnce(xmp, "optisnap:ImageRole") || undefined,
    channelsFound: parseChannels(xmp),
  };
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes[0] === 0xff && bytes[1] === 0xd8;
}
function isPng(bytes: Uint8Array): boolean {
  return bytes[0] === 0x89 && bytes[1] === 0x50;
}
function isWebp(bytes: Uint8Array): boolean {
  // "RIFF" .... "WEBP"
  return bytes.length > 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
}
function isMp4Family(bytes: Uint8Array): boolean {
  return bytes.length > 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70; // "ftyp" a offset 4
}

/* ---------------------------------------------------------- EXIF (TIFF) */

interface ExifFields {
  title: string;
  description: string;
  creator: string;
  copyright: string;
  keywords: string[];
  location: string;
  cameraInfo: string;
  capturedAt: string;
  gps: string;
}

const EMPTY_EXIF: ExifFields = {
  title: "", description: "", creator: "", copyright: "", keywords: [],
  location: "", cameraInfo: "", capturedAt: "", gps: "",
};

const TIFF_TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8, 11: 4, 12: 8 };

function parseTiffIfd(b: Uint8Array, tiffStart: number, ifdOffset: number): Map<number, { type: number; count: number; data: Uint8Array }> {
  const map = new Map<number, { type: number; count: number; data: Uint8Array }>();
  if (ifdOffset + 2 > b.length) return map;
  const little = b[tiffStart] === 0x49 && b[tiffStart + 1] === 0x49; // "II"
  const rd16 = (o: number) => (little ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const rd32 = (o: number) =>
    little
      ? ((b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0)
      : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const count = rd16(tiffStart + ifdOffset);
  let off = tiffStart + ifdOffset + 2;
  for (let i = 0; i < count && off + 12 <= b.length; i++, off += 12) {
    const tag = rd16(off);
    const type = rd16(off + 2);
    const cnt = rd32(off + 4);
    const size = (TIFF_TYPE_SIZE[type] || 1) * cnt;
    let dataStart: number;
    if (size <= 4) dataStart = off + 8;
    else dataStart = tiffStart + rd32(off + 8);
    if (dataStart + size > b.length) continue;
    map.set(tag, { type, count: cnt, data: b.subarray(dataStart, dataStart + size) });
  }
  return map;
}

function tiffAscii(f?: { data: Uint8Array }): string {
  if (!f) return "";
  const txt = new TextDecoder("utf-8").decode(f.data).replace(/\u0000[\s\S]*$/, "").trim();
  return txt;
}

/** Le stringhe XP* sono UTF-16LE con terminatore, indipendentemente dall'ordine dei byte TIFF. */
function tiffXp(f?: { data: Uint8Array }): string {
  if (!f) return "";
  const txt = new TextDecoder("utf-16le").decode(f.data).replace(/\u0000+$/g, "").trim();
  return txt;
}

function tiffRationals(f?: { data: Uint8Array }, little = false): number[] {
  if (!f) return [];
  const rd32 = (o: number) =>
    little
      ? ((f.data[o] | (f.data[o + 1] << 8) | (f.data[o + 2] << 16) | (f.data[o + 3] << 24)) >>> 0)
      : ((f.data[o] << 24) | (f.data[o + 1] << 16) | (f.data[o + 2] << 8) | f.data[o + 3]) >>> 0;
  const out: number[] = [];
  for (let i = 0; i + 8 <= f.data.length; i += 8) {
    const num = rd32(i);
    const den = rd32(i + 4);
    out.push(den ? num / den : 0);
  }
  return out;
}

/** Legge l'APP1 EXIF di un JPEG (o il chunk EXIF di un WebP) e restituisce i campi utili. */
function parseExifTiff(b: Uint8Array, tiffStart: number): ExifFields {
  try {
    const little = b[tiffStart] === 0x49 && b[tiffStart + 1] === 0x49;
    const rd32 = (o: number) =>
      little
        ? ((b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0)
        : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
    const ifd0 = parseTiffIfd(b, tiffStart, rd32(tiffStart + 4));
    // NB: keywords va SEMPRE reinizializzato — lo spread condividerebbe l'array
    // con il costante EMPTY_EXIF e si accumulerebbe tra i file analizzati.
    const out: ExifFields = { ...EMPTY_EXIF, keywords: [] };

    const desc = tiffAscii(ifd0.get(0x010e));
    const artist = tiffAscii(ifd0.get(0x013b));
    const copyright = tiffAscii(ifd0.get(0x8298));
    const xpTitle = tiffXp(ifd0.get(0x9c9b));
    const xpKeywords = tiffXp(ifd0.get(0x9c9e));
    const xpSubject = tiffXp(ifd0.get(0x9c9f));
    const make = tiffAscii(ifd0.get(0x010f));
    const model = tiffAscii(ifd0.get(0x0110));

    out.description = desc;
    out.creator = artist;
    out.copyright = copyright;
    out.title = xpTitle;
    out.keywords = xpKeywords.split(/[;,]+/).map((k) => k.trim()).filter(Boolean);
    if (!out.keywords.length && xpSubject) out.keywords = xpSubject.split(/[;,]+/).map((k) => k.trim()).filter(Boolean);
    if (make || model) out.cameraInfo = [make, model].filter(Boolean).join(" ");

    // sotto-IFD EXIF: data di scatto
    const exifPtr = ifd0.get(0x8769);
    if (exifPtr && exifPtr.data.length >= 4) {
      const rd32v = (d: Uint8Array) =>
        little
          ? ((d[0] | (d[1] << 8) | (d[2] << 16) | (d[3] << 24)) >>> 0)
          : ((d[0] << 24) | (d[1] << 16) | (d[2] << 8) | d[3]) >>> 0;
      const exifIfd = parseTiffIfd(b, tiffStart, rd32v(exifPtr.data));
      const raw = tiffAscii(exifIfd.get(0x9003)) || tiffAscii(exifIfd.get(0x0132));
      if (raw) {
        const m = raw.match(/^(\d{4}):(\d{2}):(\d{2})/);
        out.capturedAt = m ? `${m[1]}-${m[2]}-${m[3]}` : raw;
      }
    }

    // sotto-IFD GPS: coordinate decimali
    const gpsPtr = ifd0.get(0x8825);
    if (gpsPtr && gpsPtr.data.length >= 4) {
      const rd32v = (d: Uint8Array) =>
        little
          ? ((d[0] | (d[1] << 8) | (d[2] << 16) | (d[3] << 24)) >>> 0)
          : ((d[0] << 24) | (d[1] << 16) | (d[2] << 8) | d[3]) >>> 0;
      const gpsIfd = parseTiffIfd(b, tiffStart, rd32v(gpsPtr.data));
      const latRef = tiffAscii(gpsIfd.get(0x0001)) || "N";
      const lonRef = tiffAscii(gpsIfd.get(0x0003)) || "E";
      const latR = tiffRationals(gpsIfd.get(0x0002), little);
      const lonR = tiffRationals(gpsIfd.get(0x0004), little);
      if (latR.length === 3 && lonR.length === 3) {
        const lat = (latR[0] + latR[1] / 60 + latR[2] / 3600) * (latRef.startsWith("S") ? -1 : 1);
        const lon = (lonR[0] + lonR[1] / 60 + lonR[2] / 3600) * (lonRef.startsWith("W") ? -1 : 1);
        out.gps = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
      }
    }
    return out;
  } catch {
    return { ...EMPTY_EXIF, keywords: [] };
  }
}

function findExifTiffStart(bytes: Uint8Array): number | null {
  // JPEG: APP1 con "Exif\u0000\u0000"
  if (isJpeg(bytes)) {
    let i = 2;
    while (i + 4 <= bytes.length && bytes[i] === 0xff) {
      const marker = bytes[i + 1];
      if (marker === 0xda) break;
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker === 0xe1 && bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78 && bytes[i + 6] === 0x69 && bytes[i + 7] === 0x66) {
        return i + 10; // salta FF E1 len(2) + "Exif\u0000\u0000"(6)
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      i += 2 + len;
    }
    return null;
  }
  // WebP: chunk "EXIF"
  if (isWebp(bytes)) {
    let off = 12;
    while (off + 8 <= bytes.length) {
      const fourcc = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
      const size = bytes[off + 4] | (bytes[off + 5] << 8) | (bytes[off + 6] << 16) | (bytes[off + 7] << 24);
      if (fourcc === "EXIF") {
        const payload = off + 8;
        // il payload inizia con "Exif\u0000\u0000" o direttamente con il TIFF
        if (bytes[payload] === 0x45 && bytes[payload + 1] === 0x78) return payload + 6;
        if ((bytes[payload] === 0x49 && bytes[payload + 1] === 0x49) || (bytes[payload] === 0x4d && bytes[payload + 1] === 0x4d)) return payload;
      }
      off += 8 + size + (size % 2);
    }
  }
  return null;
}

/* ---------------------------------------------------------- IPTC (APP13 8BIM) */

interface IptcFields {
  title: string;
  description: string;
  byline: string;
  copyright: string;
  keywords: string[];
  city: string;
  found: boolean;
}

const EMPTY_IPTC: IptcFields = { title: "", description: "", byline: "", copyright: "", keywords: [], city: "", found: false };

function parseIptcFromJpeg(bytes: Uint8Array): IptcFields {
  // NB: keywords va SEMPRE reinizializzato — lo spread condividerrebbe l'array
  // con il costante EMPTY_IPTC e si accumulerebbe tra i file analizzati.
  const out: IptcFields = { ...EMPTY_IPTC, keywords: [] };
  // cerca i segmenti APP13 "Photoshop 3.0\u0000"
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda) break;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker === 0xed && bytes[i + 4] === 0x50 && bytes[i + 5] === 0x68) {
      // payload da i+4: "Photoshop 3.0\u0000" + blocchi 8BIM
      let p = i + 4 + 14;
      const segEnd = i + 2 + len;
      while (p + 12 <= segEnd) {
        const isBim =
          bytes[p] === 0x38 && bytes[p + 1] === 0x42 && bytes[p + 2] === 0x49 && bytes[p + 3] === 0x4d;
        if (!isBim) break;
        const resourceId = (bytes[p + 4] << 8) | bytes[p + 5];
        let nameOff = p + 6;
        const nameLen = bytes[nameOff];
        nameOff += 1 + nameLen + ((1 + nameLen) % 2);
        const size =
          ((bytes[nameOff] << 24) | (bytes[nameOff + 1] << 16) | (bytes[nameOff + 2] << 8) | bytes[nameOff + 3]) >>> 0;
        const dataStart = nameOff + 4;
        const dataEnd = dataStart + size;
        if (resourceId === 0x0404 && dataEnd <= segEnd) {
          // blocco IPTC-IIM: dataset 0x1C record dataset
          let q = dataStart;
          while (q + 5 <= dataEnd && bytes[q] === 0x1c) {
            const rec = bytes[q + 1];
            const ds = bytes[q + 2];
            let length: number;
            if (bytes[q + 3] & 0x80) {
              length = ((bytes[q + 3] & 0x7f) << 8) | bytes[q + 4];
              q += 5;
            } else {
              length = bytes[q + 3];
              q += 4;
            }
            if (q + length > dataEnd) break;
            const value = new TextDecoder("utf-8").decode(bytes.subarray(q, q + length)).replace(/\u0000+$/g, "");
            if (rec === 2) {
              if (ds === 0x05 && !out.title) out.title = value;
              else if (ds === 0x19 && value) out.keywords.push(value);
              else if (ds === 0x50 && !out.byline) out.byline = value;
              else if (ds === 0x74 && !out.copyright) out.copyright = value;
              else if (ds === 0x78 && !out.description) out.description = value;
              else if (ds === 0x5a && !out.city) out.city = value;
              else if (ds === 0x76 && !out.byline) out.byline = value; // 2:118 Contact
            }
            q += length;
          }
          out.found = true;
        }
        p = dataEnd;
      }
    }
    i += 2 + len;
  }
  return out;
}

/* ---------------------------------------------------------- PNG tEXt/iTXt */

function readPngTextFields(bytes: Uint8Array): { title: string; author: string; description: string; copyright: string; keywords: string[] } | null {
  if (!isPng(bytes)) return null;
  const dec = new TextDecoder("utf-8");
  const out = { title: "", author: "", description: "", copyright: "", keywords: [] as string[] };
  let off = 8;
  while (off + 8 <= bytes.length) {
    const len = ((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0;
    const type = dec.decode(bytes.subarray(off + 4, off + 8));
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd > bytes.length) break;
    if (type === "tEXt" || type === "iTXt") {
      let p = dataStart;
      while (p < dataEnd && bytes[p] !== 0) p++;
      const keyword = dec.decode(bytes.subarray(dataStart, p));
      let textStart = p + 1;
      if (type === "iTXt") {
        textStart += 2; // flag + metodo compressione
        while (textStart < dataEnd && bytes[textStart] !== 0) textStart++;
        textStart++;
        while (textStart < dataEnd && bytes[textStart] !== 0) textStart++;
        textStart++;
      }
      const value = dec.decode(bytes.subarray(textStart, dataEnd)).replace(/\u0000+$/g, "").trim();
      if (value) {
        if (keyword === "Title") out.title = value;
        else if (keyword === "Author") out.author = value;
        else if (keyword === "Description") out.description = value;
        else if (keyword === "Copyright") out.copyright = value;
        else if (keyword === "Keywords") out.keywords = value.split(/[,;]+/).map((k) => k.trim()).filter(Boolean);
      }
    }
    if (type === "IEND") break;
    off = dataEnd + 4;
  }
  return out;
}

/* ---------------------------------------------------------- WebP XMP */

function readWebpXmp(bytes: Uint8Array): string | null {
  if (!isWebp(bytes)) return null;
  let off = 12;
  while (off + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
    const size = bytes[off + 4] | (bytes[off + 5] << 8) | (bytes[off + 6] << 16) | (bytes[off + 7] << 24);
    if (fourcc === "XMP ") {
      return new TextDecoder("utf-8").decode(bytes.subarray(off + 8, off + 8 + size));
    }
    off += 8 + size + (size % 2);
  }
  return null;
}

/* ---------------------------------------------------------- ispezione */

const EMPTY_FIELDS: XmpFields = {
  title: "", description: "", creator: "", copyright: "", keywords: [],
  location: "", email: "", phone: "", website: "", hasIptcContact: false, channelsFound: [],
};

export function inspectBytes(bytes: Uint8Array): InspectedFields | null {
  // video MP4/MOV/M4V
  if (isMp4Family(bytes)) {
    const xmp = readXmpFromMp4(bytes);
    const tags = readMp4Tags(bytes);
    const f: XmpFields = xmp ? parseXmpFields(xmp) : { ...EMPTY_FIELDS, keywords: [], channelsFound: [] };
    const tagsFound = Object.entries(tags).map(([k]) => k);
    return {
      kind: "video",
      title: tags.title || f.title || "",
      description: tags.description || f.description || "",
      creator: tags.artist || f.creator || "",
      copyright: f.copyright || "",
      keywords: f.keywords || [],
      location: f.location || "",
      email: f.email || "",
      phone: f.phone || "",
      website: f.website || "",
      technical: {
        container: "MP4/MOV (ISO BMFF)",
        hasXmp: !!xmp,
        hasIptcContact: !!(f.email || f.phone || f.website),
        hasExif: false,
        tagsFound,
      },
      recordId: f.recordId,
      shortId: f.shortId,
      typology: f.typology,
      refUrl: f.refUrl,
      role: f.role,
      channelsFound: f.channelsFound || [],
    };
  }

  // immagini: JPEG / PNG / WebP (sconosciuto → null, la UI mostra un avviso)
  const unknown = !isJpeg(bytes) && !isPng(bytes) && !isWebp(bytes);
  const xmpRaw = isJpeg(bytes) || isPng(bytes) ? readXmpFromBytes(bytes) : readWebpXmp(bytes);
  if (unknown && !xmpRaw) return null;

  const f: XmpFields = xmpRaw
    ? parseXmpFields(xmpRaw)
    : { ...EMPTY_FIELDS, keywords: [], channelsFound: [] };

  // EXIF (JPEG APP1 o chunk WebP EXIF)
  const exifTiffStart = findExifTiffStart(bytes);
  const ex = exifTiffStart !== null ? parseExifTiff(bytes, exifTiffStart) : { ...EMPTY_EXIF, keywords: [] };

  // IPTC-IIM (solo JPEG APP13)
  const iptc = isJpeg(bytes) ? parseIptcFromJpeg(bytes) : { ...EMPTY_IPTC, keywords: [] };

  // testi PNG (tEXt/iTXt)
  const pngText = isPng(bytes) ? readPngTextFields(bytes) : null;

  // fusione con priorità XMP > IPTC > PNG text > EXIF
  const keywords =
    f.keywords.length ? f.keywords
    : iptc.keywords.length ? iptc.keywords
    : pngText?.keywords.length ? pngText.keywords
    : ex.keywords;

  return {
    kind: "photo",
    title: f.title || iptc.title || pngText?.title || ex.title || "",
    description: f.description || iptc.description || pngText?.description || ex.description || "",
    creator: f.creator || iptc.byline || pngText?.author || ex.creator || "",
    copyright: f.copyright || iptc.copyright || pngText?.copyright || ex.copyright || "",
    keywords,
    location: f.location || iptc.city || ex.location || "",
    email: f.email || "",
    phone: f.phone || "",
    website: f.website || "",
    technical: {
      container: isPng(bytes) ? "PNG" : isJpeg(bytes) ? "JPEG" : isWebp(bytes) ? "WebP" : "Sconosciuto",
      hasXmp: !!xmpRaw,
      hasIptcContact: !!(f.email || f.phone || f.website) || iptc.found,
      hasExif: exifTiffStart !== null,
      tagsFound: [],
      cameraInfo: ex.cameraInfo || undefined,
      capturedAt: ex.capturedAt || undefined,
      gps: ex.gps || undefined,
    },
    recordId: f.recordId,
    shortId: f.shortId,
    typology: f.typology,
    refUrl: f.refUrl,
    role: f.role,
    channelsFound: f.channelsFound || [],
  };
}

function hasExifSegment(bytes: Uint8Array): boolean {
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda) break;
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker === 0xe1 && bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78) return true; // "Exif"
    i += 2 + len;
  }
  return false;
}

/** Ricostruisce un PhotoMeta dai campi ispezionati, per riscrivere il file. */
export function metaFromInspected(f: InspectedFields, previous?: PhotoMeta): PhotoMeta {
  const meta: PhotoMeta = previous
    ? { ...previous }
    : {
        title: "",
        altText: "",
        caption: "",
        slug: "",
        category: "Photography",
        keywords: [],
        creatorName: "",
        website: "",
        email: "",
        phone: "",
        location: "",
        copyright: "",
        platformCopy: {} as PhotoMeta["platformCopy"],
        generatedAt: new Date().toISOString(),
      };
  meta.title = f.title || meta.title;
  meta.altText = f.description || meta.altText;
  meta.caption = f.description || meta.caption;
  meta.keywords = f.keywords.length ? f.keywords : meta.keywords;
  meta.creatorName = f.creator || meta.creatorName;
  meta.copyright = f.copyright || meta.copyright;
  meta.location = f.location || meta.location;
  meta.email = f.email || meta.email;
  meta.phone = f.phone || meta.phone;
  meta.website = f.website || meta.website;
  if (f.typology) meta.typology = f.typology as PhotoMeta["typology"];
  if (f.refUrl) meta.refUrl = f.refUrl;
  if (f.role) meta.role = f.role as PhotoMeta["role"];
  return meta;
}
