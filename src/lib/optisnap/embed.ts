import { buildXmp, XMP_NS } from "./xmp";
import { isVideoMime, writeVideoMeta, readXmpFromMp4, extForVideoMime } from "./video";
import type { PhotoMeta, VerificationResult } from "./types";

/* ---------------------------------------------- byte helpers */

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");

function asciiBytes(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function startsWithAscii(b: Uint8Array, off: number, s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    if (off + i >= b.length || b[off + i] !== (s.charCodeAt(i) & 0xff)) return false;
  }
  return true;
}

function concat(...arrs: Uint8Array[]): Uint8Array {
  const total = arrs.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const a of arrs) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

/* ---------------------------------------------- CRC32 (PNG) */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* ---------------------------------------------- JPEG embed */

const JPEG_XMP_KEY = XMP_NS; // "http://ns.adobe.com/xap/1.0/\u0000"

function isJpegXmpSegment(b: Uint8Array, segStart: number, segLen: number): boolean {
  // segStart points at payload (after FF E1 len-hi len-lo)
  return startsWithAscii(b, segStart, "http://ns.adobe.com/xap/1.0/");
}

/** Insert (or replace) an XMP APP1 segment in a JPEG byte stream. */
export function embedXmpInJpeg(jpeg: Uint8Array, xmp: string): Uint8Array {
  const packet = enc.encode(xmp);
  const nsBytes = asciiBytes(JPEG_XMP_KEY);
  const payloadLen = nsBytes.length + packet.length;
  if (payloadLen > 65533 - 2) {
    throw new Error("XMP payload too large for a single JPEG segment");
  }
  const seg = concat(
    new Uint8Array([0xff, 0xe1, (payloadLen + 2) >> 8, (payloadLen + 2) & 0xff]),
    nsBytes,
    packet
  );

  // Walk past SOI + APP0 + APP1-EXIF, and drop any existing XMP APP1.
  const out: Uint8Array[] = [jpeg.subarray(0, 2)]; // SOI
  let i = 2;
  while (i + 4 <= jpeg.length && jpeg[i] === 0xff) {
    const marker = jpeg[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) break;
    const len = (jpeg[i + 2] << 8) | jpeg[i + 3];
    const segEnd = i + 2 + len;
    if (marker === 0xe0) {
      out.push(jpeg.subarray(i, segEnd));
      i = segEnd;
      continue;
    }
    if (marker === 0xe1) {
      if (isJpegXmpSegment(jpeg, i + 4, len)) {
        // skip (drop) existing XMP segment
        i = segEnd;
        continue;
      }
      out.push(jpeg.subarray(i, segEnd)); // e.g. EXIF
      i = segEnd;
      continue;
    }
    break;
  }
  out.push(seg);
  out.push(jpeg.subarray(i));
  return concat(...out);
}

/* ---------------------------------------------- PNG embed */

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const len = data.length;
  const head = new Uint8Array(8);
  head[0] = (len >>> 24) & 0xff;
  head[1] = (len >>> 16) & 0xff;
  head[2] = (len >>> 8) & 0xff;
  head[3] = len & 0xff;
  for (let i = 0; i < 4; i++) head[4 + i] = type.charCodeAt(i) & 0xff;
  const crc = crc32(concat(head.subarray(4), data));
  const crcB = new Uint8Array(4);
  crcB[0] = (crc >>> 24) & 0xff;
  crcB[1] = (crc >>> 16) & 0xff;
  crcB[2] = (crc >>> 8) & 0xff;
  crcB[3] = crc & 0xff;
  return concat(head, data, crcB);
}

/** Insert (or replace) an iTXt chunk with keyword XML:com.adobe.xmp. */
export function embedXmpInPng(png: Uint8Array, xmp: string): Uint8Array {
  const keyword = asciiBytes("XML:com.adobe.xmp\u0000");
  const text = enc.encode(xmp);
  // keyword, compression flag 0, method 0, language \u0000, translated \u0000, text
  const data = concat(keyword, new Uint8Array([0, 0, 0, 0]), text);
  const chunk = pngChunk("iTXt", data);

  // walk chunks; insert after IHDR, drop existing XMP iTXt/tEXt/zTXt
  const out: Uint8Array[] = [png.subarray(0, 8)];
  let off = 8;
  let inserted = false;
  while (off + 8 <= png.length) {
    const len = (png[off] << 24) | (png[off + 1] << 16) | (png[off + 2] << 8) | png[off + 3];
    const type = dec.decode(png.subarray(off + 4, off + 8));
    const chunkEnd = off + 12 + len;
    if (type === "IHDR") {
      out.push(png.subarray(off, chunkEnd));
      off = chunkEnd;
      continue;
    }
    if (
      (type === "iTXt" || type === "tEXt" || type === "zTXt") &&
      startsWithAscii(png, off + 8, "XML:com.adobe.xmp")
    ) {
      // drop existing XMP chunk
      off = chunkEnd;
      continue;
    }
    if (!inserted) {
      out.push(chunk);
      inserted = true;
    }
    out.push(png.subarray(off, chunkEnd));
    off = chunkEnd;
    if (type === "IEND") break;
  }
  if (!inserted) out.push(chunk);
  return concat(...out);
}

/* ---------------------------------------------- read-back */

/** Extract the embedded XMP packet from a JPG or PNG byte stream. */
export function readXmpFromBytes(bytes: Uint8Array): string | null {
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 4 <= bytes.length && bytes[i] === 0xff) {
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker === 0xe1 && isJpegXmpSegment(bytes, i + 4, len)) {
        const payload = bytes.subarray(i + 4 + JPEG_XMP_KEY.length, i + 2 + len);
        const text = dec.decode(payload);
        const end = text.indexOf('<?xpacket end');
        return end >= 0 ? text.slice(0, end) : text;
      }
      if (marker === 0xda) break; // start of scan
      i += 2 + len;
    }
    return null;
  }
  // PNG
  let ok = true;
  for (let i = 0; i < 8; i++) if (bytes[i] !== PNG_SIG[i]) ok = false;
  if (ok) {
    let off = 8;
    while (off + 8 <= bytes.length) {
      const len = (bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3];
      const type = dec.decode(bytes.subarray(off + 4, off + 8));
      if ((type === "iTXt" || type === "tEXt" || type === "zTXt") && startsWithAscii(bytes, off + 8, "XML:com.adobe.xmp")) {
        let dataStart = off + 8 + "XML:com.adobe.xmp".length;
        if (type === "iTXt") {
          // skip compression flag/method, language \u0000, translated \u0000
          dataStart += 2;
          while (dataStart < bytes.length && bytes[dataStart] !== 0) dataStart++;
          dataStart++;
          while (dataStart < bytes.length && bytes[dataStart] !== 0) dataStart++;
          dataStart++;
        } else {
          while (dataStart < bytes.length && bytes[dataStart] !== 0) dataStart++;
          dataStart++;
        }
        const text = dec.decode(bytes.subarray(dataStart, off + 8 + len));
        const end = text.indexOf('<?xpacket end');
        return end >= 0 ? text.slice(0, end) : text;
      }
      if (type === "IEND") break;
      off += 12 + len;
    }
  }
  return null;
}

/* ---------------------------------------------- verification */

const VERIFY_FIELDS: { key: string; label: string; test: (xmp: string) => boolean }[] = [
  { key: "title", label: "dc:title", test: (x) => /<dc:title>/.test(x) },
  { key: "description", label: "dc:description", test: (x) => /<dc:description>/.test(x) },
  { key: "creator", label: "dc:creator", test: (x) => /<dc:creator>/.test(x) },
  { key: "keywords", label: "dc:subject keywords", test: (x) => /<dc:subject>/.test(x) },
  { key: "headline", label: "photoshop:Headline", test: (x) => /photoshop:Headline/.test(x) },
  { key: "credit", label: "photoshop:Credit", test: (x) => /photoshop:Credit/.test(x) },
  { key: "rights", label: "dc:rights / xmpRights", test: (x) => /<dc:rights>|xmpRights:Marked/.test(x) },
  { key: "webstatement", label: "xmpRights:WebStatement", test: (x) => /xmpRights:WebStatement/.test(x) },
  { key: "email", label: "IPTC contact email", test: (x) => /CiEmailWork/.test(x) },
  { key: "url", label: "IPTC contact URL", test: (x) => /CiUrlWork/.test(x) },
  { key: "social", label: "social captions (6 platforms)", test: (x) => /optisnap:(instagram|tiktok|facebook|linkedin|pinterest|youtube)/.test(x) },
  { key: "schema", label: "Schema.org JSON-LD", test: (x) => /schema\.org|@context/.test(x) },
  { key: "og", label: "Open Graph snippet", test: (x) => /og:title|og:image/.test(x) },
];

export function verifyXmp(xmp: string | null): VerificationResult {
  const missing: string[] = [];
  let passed = 0;
  if (!xmp) {
    return { at: new Date().toISOString(), found: false, passed: 0, total: VERIFY_FIELDS.length, missing: ["No XMP packet found"] };
  }
  for (const f of VERIFY_FIELDS) {
    if (f.test(xmp)) passed++;
    else missing.push(f.label);
  }
  return { at: new Date().toISOString(), found: true, passed, total: VERIFY_FIELDS.length, missing };
}

/* ---------------------------------------------- format conversion */

export interface EmbeddableImage {
  /** "photo" (implicito) per le immagini JPEG/PNG. */
  kind?: "photo";
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png";
  converted: boolean;
  width: number;
  height: number;
  blob: Blob;
}

/** Video MP4/MOV/X-M4V pronto per la scrittura dei metadati (Ispeziona). */
export interface VideoMedia {
  kind: "video";
  bytes: Uint8Array;
  mimeType: "video/mp4" | "video/quicktime" | "video/x-m4v";
  blob: Blob;
  converted: false;
}

const EMBEDDABLE = new Set(["image/jpeg", "image/jpg", "image/png"]);

/** Convert non-embeddable formats (WebP etc.) to JPEG via canvas. */
export async function makeEmbeddable(file: File | Blob): Promise<EmbeddableImage> {
  const type = (file as File).type || "image/jpeg";
  const bitmap = await createImageBitmap(file);
  if (EMBEDDABLE.has(type)) {
    const buf = new Uint8Array(await file.arrayBuffer());
    return {
      bytes: buf,
      mimeType: type === "image/png" ? "image/png" : "image/jpeg",
      converted: false,
      width: bitmap.width,
      height: bitmap.height,
      blob: file,
    };
  }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D not available");
  ctx.drawImage(bitmap, 0, 0);
  const blob: Blob = await new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error("JPEG conversion failed"))), "image/jpeg", 0.92)
  );
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    mimeType: "image/jpeg",
    converted: true,
    width: bitmap.width,
    height: bitmap.height,
    blob,
  };
}

/* ---------------------------------------------- embed + verify */

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  verification: VerificationResult;
}

/** Esporta il file stesso (immagine o video) con i metadati incorporati. */
export async function embedAndBuildExport(
  image: EmbeddableImage | VideoMedia,
  meta: PhotoMeta,
  baseName: string
): Promise<ExportResult> {
  const xmp = buildXmp(meta);

  /* --- video: tag contenitore + XMP tramite il motore MP4/MOV --- */
  if (image.kind === "video" || isVideoMime(image.mimeType)) {
    const tags: Record<string, string> = {
      title: meta.title,
      description: meta.caption,
      creator: meta.creatorName,
      ...(meta.copyright ? { copyright: meta.copyright } : {}),
      ...(meta.keywords.length ? { keywords: meta.keywords.join(", ") } : {}),
    };
    const written = writeVideoMeta(image.bytes, tags, xmp);
    if (!written.ok) throw new Error(written.reason || "Scrittura metadati video non riuscita");
    const blob = new Blob([written.bytes as BlobPart], { type: image.mimeType });
    const verification = verifyXmp(readXmpFromMp4(written.bytes));
    const filename = `${(meta.slug || baseName || "video").replace(/[^a-z0-9-_]/gi, "").toLowerCase() || "video"}.${extForVideoMime(image.mimeType)}`;
    return { blob, filename, mimeType: image.mimeType, verification };
  }

  /* --- immagini JPEG/PNG --- */
  let bytes: Uint8Array;
  if (image.mimeType === "image/png") bytes = embedXmpInPng(image.bytes, xmp);
  else bytes = embedXmpInJpeg(image.bytes, xmp);
  const blob = new Blob([bytes as BlobPart], { type: image.mimeType });
  const verification = verifyXmp(readXmpFromBytes(bytes));
  const filename = `${(meta.slug || baseName || "photo").replace(/[^a-z0-9-_]/gi, "").toLowerCase() || "photo"}.${image.mimeType === "image/png" ? "png" : "jpg"}`;
  return { blob, filename, mimeType: image.mimeType, verification };
}

/** Sidecar fallback (.xmp) for formats the browser cannot embed into. */
export function buildSidecar(meta: PhotoMeta): Blob {
  return new Blob([buildXmp(meta)], { type: "application/rdf+xml" });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
