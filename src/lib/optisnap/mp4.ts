/* mp4.ts — lettura e scrittura dei tag del contenitore MP4 / MOV (QuickTime).
 *
 * Lettura: box ftyp, moov/mvhd, trak/tkhd, stsd (codec) e moov/udta/meta
 * (stile iTunes "ilst" con chiavi 4CC e stile Apple "mdta" con box "keys",
 * più l'atomo "xml " con il pacchetto XMP).
 *
 * Scrittura: ricostruisce il box udta/meta/ilst preservando gli altri box
 * figli di udta e l'eventuale XMP esistente, poi riallinea le tabelle
 * stco/co64 quando mdat segue moov (delta di dimensione).
 */

export interface TechRow {
  label: string;
  value: string;
}

/* ---------------------------------------------- helper byte */

function be32(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}

function be64(b: Uint8Array, o: number): number {
  return be32(b, o) * 4294967296 + be32(b, o + 4);
}

function typeAscii(b: Uint8Array, o: number): string {
  return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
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

function u32(v: number): Uint8Array {
  const out = new Uint8Array(4);
  out[0] = (v >>> 24) & 0xff;
  out[1] = (v >>> 16) & 0xff;
  out[2] = (v >>> 8) & 0xff;
  out[3] = v & 0xff;
  return out;
}

function u64(v: number): Uint8Array {
  const hi = Math.floor(v / 4294967296);
  return concat(u32(hi), u32(v >>> 0));
}

function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");

function box(type: string, payload: Uint8Array): Uint8Array {
  if (payload.length + 8 > 0xffffffff) throw new Error(`box ${type} troppo grande`);
  return concat(u32(payload.length + 8), ascii(type), payload);
}

function fullBox(type: string, payload: Uint8Array): Uint8Array {
  return box(type, concat(new Uint8Array(4), payload));
}

/* ---------------------------------------------- parsing box */

interface Box {
  type: string;
  start: number;
  dataStart: number; // payload (per i full box va aggiunto +4)
  end: number;
}

function parseChildren(b: Uint8Array, start: number, end: number): Box[] {
  const out: Box[] = [];
  let off = start;
  while (off + 8 <= end) {
    let size = be32(b, off);
    const type = typeAscii(b, off + 4);
    let head = 8;
    if (size === 1) {
      size = be64(b, off + 8);
      head = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < head || off + size > end) break;
    out.push({ type, start: off, dataStart: off + head, end: off + size });
    off += size;
  }
  return out;
}

function findBox(boxes: Box[], type: string): Box | undefined {
  return boxes.find((b) => b.type === type);
}

/* ---------------------------------------------- mapping tag */

const ITUNES_KEY_BY_FIELD: Record<string, string> = {
  title: "\u00A9nam",
  description: "\u00A9des",
  keywords: "\u00A9key",
  copyright: "\u00A9cpy",
  creator: "\u00A9ART",
  comment: "\u00A9cmt",
  software: "\u00A9swr",
  date: "\u00A9day",
};

const ITUNES_FIELD_BY_KEY: Record<string, string> = Object.fromEntries(
  Object.entries(ITUNES_KEY_BY_FIELD).map(([f, k]) => [k, f])
);

const MDTA_KEY_BY_FIELD: Record<string, string> = {
  title: "com.apple.quicktime.title",
  description: "com.apple.quicktime.description",
  keywords: "com.apple.quicktime.keywords",
  copyright: "com.apple.quicktime.copyright",
  creator: "com.apple.quicktime.artist",
  comment: "com.apple.quicktime.comment",
  software: "com.apple.quicktime.software",
  date: "com.apple.quicktime.creationdate",
};

const MDTA_FIELD_BY_KEY: Record<string, string> = Object.fromEntries(
  Object.entries(MDTA_KEY_BY_FIELD).map(([f, k]) => [k, f])
);

/* ---------------------------------------------- lettura */

export interface Mp4Info {
  ok: boolean;
  reason?: string;
  brand: string;
  tags: Record<string, string>;
  xmp: string | null;
  technical: TechRow[];
}

interface MetaPayload {
  tags: Record<string, string>;
  xmp: string | null;
  hadMdta: boolean;
}

function readMetaBox(b: Uint8Array, meta: Box, start: number): MetaPayload {
  const tags: Record<string, string> = {};
  let xmp: string | null = null;
  let hadMdta = false;
  // meta è un full box: i figli partono dopo version/flags
  const children = parseChildren(b, meta.dataStart + 4, meta.end);
  const hdlr = findBox(children, "hdlr");
  if (hdlr) hadMdta = typeAscii(b, hdlr.dataStart + 8) === "mdta";

  // box keys (stile mdta): indice → nome completo della chiave
  const keyNames: string[] = [];
  const keys = findBox(children, "keys");
  if (keys) {
    const p = keys.dataStart + 4; // version/flags
    const count = be32(b, p);
    let off = p + 4;
    for (let i = 0; i < count && off + 8 <= keys.end; i++) {
      const size = be32(b, off);
      if (size < 12 || off + size > keys.end) break;
      // entry: size(4) 'key'(4) nsLen(4) namespace keyName
      const nsLen = be32(b, off + 8);
      const ns = dec.decode(b.subarray(off + 12, off + 12 + nsLen));
      const name = dec.decode(b.subarray(off + 12 + nsLen, off + size));
      keyNames.push(ns ? `${ns}/${name}` : name);
      off += size;
    }
  }

  const ilst = findBox(children, "ilst");
  if (ilst) {
    const items = parseChildren(b, ilst.dataStart, ilst.end);
    for (const item of items) {
      // tipo item: 4CC ("©nam") oppure indice numerico (stile mdta)
      let field: string | undefined;
      // decodifica latin1 byte-per-byte (il byte 0xA9 di ©nam non è UTF-8 valido)
      let asciiType = "";
      for (let k = 0; k < 4; k++) asciiType += String.fromCharCode(b[item.start + 4 + k]);
      if (/^[\x20-\x7e\u00a0-\u00ff]{4}$/.test(asciiType)) {
        field = ITUNES_FIELD_BY_KEY[asciiType];
        if (!field && keyNames.length) {
          const idx = Number.parseInt(asciiType, 10);
          if (Number.isFinite(idx) && idx >= 1 && idx <= keyNames.length) {
            field = MDTA_FIELD_BY_KEY[keyNames[idx - 1]] || MDTA_FIELD_BY_KEY[keyNames[idx - 1]?.split("/").pop() || ""];
          }
        }
      } else {
        const idxVal = be32(b, item.start + 4);
        if (idxVal >= 1 && idxVal <= keyNames.length) {
          field = MDTA_FIELD_BY_KEY[keyNames[idxVal - 1]] || MDTA_FIELD_BY_KEY[keyNames[idxVal - 1]?.split("/").pop() || ""];
        }
      }
      if (!field) continue;

      // dentro l'item: box "data" (version/flags + locale + valore)
      const dataBoxes = parseChildren(b, item.dataStart, item.end);
      const data = findBox(dataBoxes, "data");
      if (!data) continue;
      const flags = be32(b, data.dataStart) & 0xffffff;
      const valueBytes = b.subarray(data.dataStart + 8, data.end);
      if (flags === 1) {
        const text = dec.decode(valueBytes).replace(/\u0000+$/g, "").trim();
        if (text) tags[field] = text;
      } else if (flags === 21 || flags === 22 || flags === 23) {
        // intero con segno (1/2/4 byte) o float — mostriamo il valore grezzo
        if (valueBytes.length === 1) tags[field] = String(valueBytes[0]);
        else if (valueBytes.length === 2) tags[field] = String((valueBytes[0] << 8) | valueBytes[1]);
        else if (valueBytes.length === 4) tags[field] = String(be32(b, data.dataStart + 8));
      }
    }
  }

  const xmlBox = findBox(children, "xml ");
  if (xmlBox) {
    xmp = dec.decode(b.subarray(xmlBox.dataStart, xmlBox.end));
  }
  return { tags, xmp, hadMdta };
}

export function readMp4(bytes: Uint8Array): Mp4Info {
  const top = parseChildren(bytes, 0, bytes.length);
  const ftyp = findBox(top, "ftyp");
  const moov = findBox(top, "moov");
  const technical: TechRow[] = [];
  const brand = ftyp ? dec.decode(bytes.subarray(ftyp.dataStart, ftyp.dataStart + 4)) : "";
  if (!moov) {
    return { ok: false, reason: "moov non trovato: file video non leggibile", brand, tags: {}, xmp: null, technical };
  }

  const moovChildren = parseChildren(bytes, moov.dataStart, moov.end);

  // mvhd — durata
  const mvhd = findBox(moovChildren, "mvhd");
  let seconds = 0;
  if (mvhd) {
    const p = mvhd.dataStart;
    const version = bytes[p];
    const timescale = version === 1 ? be32(bytes, p + 20) : be32(bytes, p + 12);
    const duration = version === 1 ? be64(bytes, p + 24) : be32(bytes, p + 16);
    if (timescale > 0) seconds = duration / timescale;
  }

  // trak — dimensioni video e codec
  let width = 0;
  let height = 0;
  let codec = "";
  const traks = moovChildren.filter((b) => b.type === "trak");
  for (const trak of traks) {
    const trakChildren = parseChildren(bytes, trak.dataStart, trak.end);
    const tkhd = findBox(trakChildren, "tkhd");
    if (tkhd) {
      const w = be32(bytes, tkhd.end - 8) / 65536;
      const h = be32(bytes, tkhd.end - 4) / 65536;
      if (w > width) {
        width = w;
        height = h;
      }
    }
    const mdia = findBox(trakChildren, "mdia");
    if (mdia) {
      const mdiaChildren = parseChildren(bytes, mdia.dataStart, mdia.end);
      const minf = findBox(mdiaChildren, "minf");
      if (minf) {
        const minfChildren = parseChildren(bytes, minf.dataStart, minf.end);
        const stbl = findBox(minfChildren, "stbl");
        if (stbl) {
          const stblChildren = parseChildren(bytes, stbl.dataStart, stbl.end);
          const stsd = findBox(stblChildren, "stsd");
          if (stsd && !codec) {
            const entries = parseChildren(bytes, stsd.dataStart + 8, stsd.end);
            if (entries.length) codec = entries[0].type;
          }
        }
      }
    }
  }

  // udta/meta — tag utente + XMP
  let meta: MetaPayload = { tags: {}, xmp: null, hadMdta: false };
  const udta = findBox(moovChildren, "udta");
  if (udta) {
    const udtaChildren = parseChildren(bytes, udta.dataStart, udta.end);
    const metaBox = findBox(udtaChildren, "meta");
    if (metaBox) meta = readMetaBox(bytes, metaBox, udta.start);
  }
  if (!Object.keys(meta.tags).length) {
    const metaDirect = findBox(moovChildren, "meta");
    if (metaDirect) meta = readMetaBox(bytes, metaDirect, moov.start);
  }

  technical.push({ label: "Formato contenitore", value: brand ? `ISO-BMFF (${brand})` : "ISO-BMFF" });
  if (seconds > 0) {
    const mm = Math.floor(seconds / 60);
    const ss = Math.round(seconds % 60);
    technical.push({ label: "Durata", value: `${mm}:${String(ss).padStart(2, "0")}` });
  }
  if (width > 0) technical.push({ label: "Dimensioni", value: `${Math.round(width)}×${Math.round(height)} px` });
  if (codec) technical.push({ label: "Codec (traccia principale)", value: codec });
  technical.push({ label: "Peso", value: `${(bytes.length / 1048576).toFixed(1)} MB` });

  return {
    ok: true,
    brand,
    tags: meta.tags,
    xmp: meta.xmp,
    technical,
  };
}

/* ---------------------------------------------- scrittura */

export interface Mp4WriteResult {
  bytes: Uint8Array;
  ok: boolean;
  reason?: string;
}

function hdlrPayload(handler: string, manufacturer: string): Uint8Array {
  // version/flags(4) + predefined(4) + handler(4) + manufacturer/reserved(4) + reserved(8) + name(1)
  return concat(
    new Uint8Array(4),
    new Uint8Array(4),
    ascii(handler),
    ascii(manufacturer),
    new Uint8Array(8),
    new Uint8Array(1)
  );
}

function dataBoxText(value: string): Uint8Array {
  return box("data", concat(u32(1), new Uint8Array(4), enc.encode(value)));
}

function buildItunesIlst(entries: [string, string][]): Uint8Array {
  const items: Uint8Array[] = [];
  for (const [field, value] of entries) {
    const key = ITUNES_KEY_BY_FIELD[field];
    if (!key || !value) continue;
    items.push(box(key, dataBoxText(value)));
  }
  return box("ilst", concat(...items));
}

function buildMdtaMeta(entries: [string, string][], xmlBox?: Uint8Array): Uint8Array {
  const keys = entries.map(([f]) => MDTA_KEY_BY_FIELD[f]).filter(Boolean);
  const ns = "mdta";
  const keyEntries = keys.map((k) => {
    const payload = concat(u32(ns.length), ascii(ns), ascii(k));
    return concat(u32(payload.length + 8), ascii("key"), payload);
  });
  const keysBox = fullBox(
    "keys",
    concat(u32(keys.length), concat(...keyEntries))
  );
  const items: Uint8Array[] = [];
  entries.forEach(([field, value], i) => {
    if (!value || !keys[i]) return;
    items.push(box(String(i + 1).padStart(4, "0"), dataBoxText(value)));
  });
  const ilst = box("ilst", concat(...items));
  const children: Uint8Array[] = [box("hdlr", hdlrPayload("mdta", "")), keysBox, ilst];
  if (xmlBox) children.push(xmlBox);
  return fullBox("meta", concat(...children));
}

function buildItunesMeta(entries: [string, string][], oldXml: Uint8Array | null): Uint8Array {
  const children: Uint8Array[] = [
    box("hdlr", hdlrPayload("mdir", "appl")),
    buildItunesIlst(entries),
  ];
  if (oldXml) children.push(oldXml);
  return fullBox("meta", concat(...children));
}

/** Riallinea le tabelle stco/co64 contenute nel moov nuovo quando mdat segue moov. */
function fixChunkOffsets(moov: Uint8Array, moovEndOld: number, delta: number): Uint8Array {
  const out = new Uint8Array(moov);
  const walk = (start: number, end: number): void => {
    for (const child of parseChildren(out, start, end)) {
      if (child.type === "stco") {
        const p = child.dataStart + 4;
        const count = be32(out, p);
        for (let i = 0; i < count; i++) {
          const off = p + 4 + i * 4;
          const v = be32(out, off);
          if (v > moovEndOld) {
            const nv = v + delta;
            out[off] = (nv >>> 24) & 0xff;
            out[off + 1] = (nv >>> 16) & 0xff;
            out[off + 2] = (nv >>> 8) & 0xff;
            out[off + 3] = nv & 0xff;
          }
        }
      } else if (child.type === "co64") {
        const p = child.dataStart + 4;
        const count = be32(out, p);
        for (let i = 0; i < count; i++) {
          const off = p + 4 + i * 8;
          const v = be64(out, off);
          if (v > moovEndOld) {
            const nv = v + delta;
            for (let k = 7; k >= 0; k--) {
              out[off + k] = Math.floor(nv / Math.pow(256, k)) % 256;
            }
          }
        }
      }
      walk(child.dataStart, child.end);
    }
  };
  walk(8, out.length);
  return out;
}

/**
 * Scrive i tag nel contenitore MP4/MOV.
 * Restituisce i byte aggiornati; se la riscrittura non è possibile restituisce
 * i byte originali con ok=false e un motivo leggibile.
 */
export function writeMp4Tags(input: Uint8Array, tags: Record<string, string>): Mp4WriteResult {
  try {
    const top = parseChildren(input, 0, input.length);
    const moov = findBox(top, "moov");
    if (!moov) return { bytes: input, ok: false, reason: "moov non trovato" };

    const moovChildren = parseChildren(input, moov.dataStart, moov.end);
    const udta = findBox(moovChildren, "udta");

    let udtaOther: Uint8Array[] = [];
    let oldXml: Uint8Array | null = null;
    let hadMdta = false;
    let existingTags: Record<string, string> = {};
    if (udta) {
      const udtaChildren = parseChildren(input, udta.dataStart, udta.end);
      const metaBox = findBox(udtaChildren, "meta");
      if (metaBox) {
        const old = readMetaBox(input, metaBox, 0);
        existingTags = old.tags;
        hadMdta = old.hadMdta;
        const metaChildren = parseChildren(input, metaBox.dataStart + 4, metaBox.end);
        const xmlBox = findBox(metaChildren, "xml ");
        if (xmlBox) oldXml = input.subarray(xmlBox.start, xmlBox.end);
      }
      udtaOther = udtaChildren.filter((b) => b.type !== "meta").map((b) => input.subarray(b.start, b.end));
    }

    // unione: i tag esistenti si preservano, quelli passati vincono
    const FIELD_ORDER = ["title", "creator", "description", "comment", "keywords", "software", "date", "copyright"];
    const merged = new Map<string, string>();
    for (const field of FIELD_ORDER) {
      const old = (existingTags[field] || "").trim();
      if (old) merged.set(field, old);
    }
    for (const field of FIELD_ORDER) {
      const v = (tags[field] || "").trim();
      if (v) merged.set(field, v);
    }
    const entries: [string, string][] = FIELD_ORDER.filter((f) => merged.has(f)).map((f) => [f, merged.get(f) as string]);
    if (!entries.length) {
      return { bytes: input, ok: false, reason: "nessun tag da scrivere" };
    }

    const metaBoxBytes = hadMdta
      ? buildMdtaMeta(entries)
      : buildItunesMeta(entries, oldXml);
    const udtaInner = concat(...udtaOther, metaBoxBytes);
    const newUdta = box("udta", udtaInner);

    // moov nuovo: sostituisci udta esistente oppure aggiungi in coda
    const moovParts: Uint8Array[] = [];
    let replaced = false;
    for (const child of moovChildren) {
      if (child.type === "udta") {
        moovParts.push(newUdta);
        replaced = true;
      } else {
        moovParts.push(input.subarray(child.start, child.end));
      }
    }
    if (!replaced) moovParts.push(newUdta);
    let newMoov = box("moov", concat(...moovParts));

    const delta = newMoov.length - (moov.end - moov.start);
    if (delta !== 0) {
      // se mdat (o qualsiasi media) segue moov, gli offset chunk assoluti slittano
      const hasMediaAfter = top.some((b) => b.start >= moov.end && (b.type === "mdat" || b.type === "free" || b.type === "skip"));
      if (hasMediaAfter) {
        newMoov = fixChunkOffsets(newMoov, moov.end, delta);
      }
    }

    const parts: Uint8Array[] = [];
    for (const child of top) {
      if (child.type === "moov") parts.push(newMoov);
      else parts.push(input.subarray(child.start, child.end));
    }
    return { bytes: concat(...parts), ok: true };
  } catch (err) {
    return {
      bytes: input,
      ok: false,
      reason: err instanceof Error ? err.message : "riscrittura non riuscita",
    };
  }
}

/**
 * Scrive i tag e il pacchetto XMP nel contenitore MP4/MOV.
 *
 * Ricostruisce moov/udta/meta preservando gli altri box figli e lo stile
 * handler già presente (mdta o iTunes), sostituisce sempre l'XMP esistente
 * con il pacchetto passato e riallinea le tabelle stco/co64 quando la
 * dimensione di moov cambia (mdat che segue moov).
 */
export function embedXmpInMp4(input: Uint8Array, xmp: string, tags: Record<string, string>): Mp4WriteResult {
  try {
    const top = parseChildren(input, 0, input.length);
    const moov = findBox(top, "moov");
    if (!moov) return { bytes: input, ok: false, reason: "moov non trovato" };

    const moovChildren = parseChildren(input, moov.dataStart, moov.end);
    const udta = findBox(moovChildren, "udta");

    let udtaOther: Uint8Array[] = [];
    let existingTags: Record<string, string> = {};
    let hadMdta = false;
    if (udta) {
      const udtaChildren = parseChildren(input, udta.dataStart, udta.end);
      const metaBox = findBox(udtaChildren, "meta");
      if (metaBox) {
        const old = readMetaBox(input, metaBox, 0);
        existingTags = old.tags;
        hadMdta = old.hadMdta;
      }
      udtaOther = udtaChildren.filter((b) => b.type !== "meta").map((b) => input.subarray(b.start, b.end));
    }

    // unione: i tag esistenti si preservano, quelli passati vincono
    const FIELD_ORDER = ["title", "creator", "description", "comment", "keywords", "software", "date", "copyright"];
    const merged = new Map<string, string>();
    for (const field of FIELD_ORDER) {
      const old = (existingTags[field] || "").trim();
      if (old) merged.set(field, old);
    }
    for (const field of FIELD_ORDER) {
      const v = (tags[field] || "").trim();
      if (v) merged.set(field, v);
    }
    const entries: [string, string][] = FIELD_ORDER.filter((f) => merged.has(f)).map((f) => [f, merged.get(f) as string]);

    // l'XMP passato sostituisce sempre l'eventuale pacchetto esistente
    const xmlBoxBytes = box("xml ", enc.encode(xmp));
    const metaBoxBytes = hadMdta
      ? buildMdtaMeta(entries, xmlBoxBytes)
      : buildItunesMeta(entries, xmlBoxBytes);
    const udtaInner = concat(...udtaOther, metaBoxBytes);
    const newUdta = box("udta", udtaInner);

    const moovParts: Uint8Array[] = [];
    let replaced = false;
    for (const child of moovChildren) {
      if (child.type === "udta") {
        moovParts.push(newUdta);
        replaced = true;
      } else {
        moovParts.push(input.subarray(child.start, child.end));
      }
    }
    if (!replaced) moovParts.push(newUdta);
    let newMoov = box("moov", concat(...moovParts));

    const delta = newMoov.length - (moov.end - moov.start);
    if (delta !== 0) {
      const hasMediaAfter = top.some((b) => b.start >= moov.end && (b.type === "mdat" || b.type === "free" || b.type === "skip"));
      if (hasMediaAfter) {
        newMoov = fixChunkOffsets(newMoov, moov.end, delta);
      }
    }

    const parts: Uint8Array[] = [];
    for (const child of top) {
      if (child.type === "moov") parts.push(newMoov);
      else parts.push(input.subarray(child.start, child.end));
    }
    return { bytes: concat(...parts), ok: true };
  } catch (err) {
    return {
      bytes: input,
      ok: false,
      reason: err instanceof Error ? err.message : "scrittura XMP non riuscita",
    };
  }
}

/**
 * Aggiorna il pacchetto XMP già presente nel contenitore senza cambiare le
 * dimensioni del file (patch in-place, sempre sicura). Restituisce ok=false
 * se non esiste un atomo "xml " o se il nuovo pacchetto è più grande.
 */
export function patchMp4Xmp(input: Uint8Array, xmp: string): Mp4WriteResult {
  try {
    const top = parseChildren(input, 0, input.length);
    const moov = findBox(top, "moov");
    if (!moov) return { bytes: input, ok: false, reason: "moov non trovato" };
    const moovChildren = parseChildren(input, moov.dataStart, moov.end);
    const udta = findBox(moovChildren, "udta");
    if (!udta) return { bytes: input, ok: false, reason: "udta non presente" };
    const udtaChildren = parseChildren(input, udta.dataStart, udta.end);
    const metaBox = findBox(udtaChildren, "meta");
    if (!metaBox) return { bytes: input, ok: false, reason: "meta non presente" };
    const metaChildren = parseChildren(input, metaBox.dataStart + 4, metaBox.end);
    const xmlBox = findBox(metaChildren, "xml ");
    if (!xmlBox) return { bytes: input, ok: false, reason: "nessun XMP esistente" };

    const oldLen = xmlBox.end - xmlBox.dataStart;
    const packet = enc.encode(xmp);
    if (packet.length > oldLen) {
      return { bytes: input, ok: false, reason: "pacchetto XMP più grande del disponibile" };
    }
    const out = new Uint8Array(input);
    out.set(packet, xmlBox.dataStart);
    // riempi il resto con newline (ignorati dai lettori XMP dopo xpacket end)
    for (let i = xmlBox.dataStart + packet.length; i < xmlBox.end; i++) out[i] = 0x0a;
    return { bytes: out, ok: true };
  } catch (err) {
    return {
      bytes: input,
      ok: false,
      reason: err instanceof Error ? err.message : "patch XMP non riuscita",
    };
  }
}
