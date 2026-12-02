import type { CreatorProfile, PhotoMeta, PlatformCopy, PlatformKey } from "./types";
import { PLATFORM_MAP } from "./platforms";

export function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const XMP_NS =
  "http://ns.adobe.com/xap/1.0/\u0000";

function alt(text: string, tag: string): string {
  if (!text) return "";
  return `<${tag}><rdf:Alt><rdf:li xml:lang="x-default">${xmlEscape(
    text
  )}</rdf:li></rdf:Alt></${tag}>`;
}

function bag(items: string[], tag: string): string {
  if (!items.length) return "";
  return `<${tag}><rdf:Bag>${items
    .map((k) => `<rdf:li>${xmlEscape(k)}</rdf:li>`)
    .join("")}</rdf:Bag></${tag}>`;
}

function seq(items: string[], tag: string): string {
  if (!items.length) return "";
  return `<${tag}><rdf:Seq>${items
    .map((k) => `<rdf:li>${xmlEscape(k)}</rdf:li>`)
    .join("")}</rdf:Seq></${tag}>`;
}

function el(tag: string, text: string): string {
  if (!text) return "";
  return `<${tag}>${xmlEscape(text)}</${tag}>`;
}

export function buildSchemaLd(meta: PhotoMeta): string {
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ImageObject",
    name: meta.title || meta.slug,
    description: meta.altText || meta.caption,
    keywords: meta.keywords.join(", "),
    creator: {
      "@type": "Person",
      name: meta.creatorName || undefined,
      email: meta.email || undefined,
      url: meta.website || undefined,
    },
    creditText: meta.creatorName || undefined,
    copyrightNotice: meta.copyright || undefined,
    license: meta.website || undefined,
    datePublished: meta.generatedAt
      ? new Date(meta.generatedAt).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10),
  };
  // strip undefined values
  const clean = JSON.parse(JSON.stringify(ld));
  return JSON.stringify(clean, null, 2);
}

export function buildOgSnippet(meta: PhotoMeta): string {
  const site = meta.website?.replace(/\/$/, "") || "https://your-site.example";
  const img = `${site}/photos/${meta.slug || "image"}.jpg`;
  return [
    `<meta property="og:title" content="${meta.title || meta.slug}" />`,
    `<meta property="og:description" content="${(meta.altText || meta.caption).slice(0, 200)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${site}/${meta.slug}" />`,
    `<meta property="og:image" content="${img}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n");
}

export interface SocialBlock {
  instagram: string;
  tiktok: string;
  facebook: string;
  linkedin: string;
  pinterest: string;
  youtube: string;
}

export function buildSocialText(meta: PhotoMeta): SocialBlock {
  const p = meta.platformCopy;
  // piattaforma senza copia generata → blocco vuoto invece di crash
  const empty = { caption: "", tags: [] as string[] };
  const ig = p.instagram || empty;
  const tt = p.tiktok || empty;
  const fb = p.facebook || empty;
  const li = p.linkedin || empty;
  const pin = p.pinterest || empty;
  const yt = p.youtube || empty;
  const tagsOf = (t: string[]) =>
    t.length ? t.map((x) => `#${x.replace(/^#/, "")}`).join(" ") : "";
  return {
    instagram: `${ig.caption}\n${tagsOf(ig.tags)}`.trim(),
    tiktok: `${tt.caption}\n${tagsOf(tt.tags)}`.trim(),
    facebook: `${fb.caption}${fb.tags.length ? `\n${tagsOf(fb.tags)}` : ""}`.trim(),
    linkedin: `${li.caption}\n${tagsOf(li.tags)}`.trim(),
    pinterest: `${pin.title ? `Pin title: ${pin.title}\n` : ""}${pin.caption}\n${tagsOf(pin.tags)}${pin.altText ? `\nAlt text: ${pin.altText}` : ""}${pin.boardSuggestion ? `\nBoard: ${pin.boardSuggestion}` : ""}${pin.destinationLink ? `\nDestination: ${pin.destinationLink}` : ""}`.trim(),
    youtube: `${yt.title ? `Title: ${yt.title}\n` : ""}${yt.caption}\n${tagsOf(yt.tags)}${yt.destinationLink ? `\n${yt.destinationLink}` : ""}`.trim(),
  };
}

/** Formato consigliato per ciascun canale (optisnap:suggestedFormat). */
const SUGGESTED_FORMAT: Record<PlatformKey, string> = {
  instagram: "4:5",
  tiktok: "9:16",
  facebook: "1:1",
  linkedin: "1.91:1",
  pinterest: "2:3",
  youtube: "9:16",
};

/**
 * Blocchi canale (optisnap:Channels) dalla copia per piattaforma: uno
 * rdf:li per piattaforma con didascalia, hashtag, alt text e formato.
 */
function channelBlocks(meta: PhotoMeta): string {
  const entries = Object.entries(meta.platformCopy || {}) as [PlatformKey, PlatformCopy | undefined][];
  const lis = entries
    .filter(([, v]) => !!v && (!!v.caption?.trim() || (!!v.tags && v.tags.length > 0)))
    .map(([key, v]) => {
      const copy = v as PlatformCopy;
      const name = PLATFORM_MAP[key]?.name || key;
      const hashtags = copy.tags.length
        ? `<optisnap:hashtags>${xmlEscape(copy.tags.map((t) => `#${t.replace(/^#/, "")}`).join(" "))}</optisnap:hashtags>`
        : "";
      return (
        `<rdf:li rdf:parseType="Resource">` +
        el("optisnap:channel", key) +
        el("optisnap:channelName", name) +
        el("optisnap:caption", copy.caption) +
        hashtags +
        el("optisnap:altText", copy.altText || "") +
        el("optisnap:suggestedFormat", SUGGESTED_FORMAT[key] || "") +
        `</rdf:li>`
      );
    });
  if (!lis.length) return "";
  return `<optisnap:Channels><rdf:Seq>${lis.join("")}</rdf:Seq></optisnap:Channels>`;
}

export function buildXmp(meta: PhotoMeta): string {
  const social = buildSocialText(meta);
  const schemaLd = buildSchemaLd(meta);
  const og = buildOgSnippet(meta);
  const contact = meta.email || meta.phone || meta.website || meta.location;
  const parts: string[] = [];
  parts.push(alt(meta.title, "dc:title"));
  parts.push(alt(meta.altText || meta.caption, "dc:description"));
  parts.push(seq(meta.creatorName ? [meta.creatorName] : [], "dc:creator"));
  parts.push(bag(meta.keywords, "dc:subject"));
  parts.push(alt(meta.copyright, "dc:rights"));
  parts.push(el("photoshop:Headline", meta.title));
  parts.push(el("photoshop:Credit", meta.creatorName));
  if (meta.copyright) {
    parts.push("<xmpRights:Marked>True</xmpRights:Marked>");
  }
  parts.push(el("xmpRights:WebStatement", meta.website));
  parts.push(alt(meta.copyright, "xmpRights:UsageTerms"));
  if (contact) {
    parts.push(
      `<Iptc4xmpCore:CreatorContactInfo rdf:parseType="Resource">` +
        el("Iptc4xmpCore:CiAdrExtadr", meta.location) +
        el("Iptc4xmpCore:CiEmailWork", meta.email) +
        el("Iptc4xmpCore:CiTelWork", meta.phone) +
        el("Iptc4xmpCore:CiUrlWork", meta.website) +
        `</Iptc4xmpCore:CreatorContactInfo>`
    );
  }
  parts.push(
    `<optisnap:Social rdf:parseType="Resource">` +
      el("optisnap:instagram", social.instagram) +
      el("optisnap:tiktok", social.tiktok) +
      el("optisnap:facebook", social.facebook) +
      el("optisnap:linkedin", social.linkedin) +
      el("optisnap:pinterest", social.pinterest) +
      el("optisnap:youtube", social.youtube) +
      `</optisnap:Social>`
  );
  parts.push(
    `<optisnap:CodeSnippets rdf:parseType="Resource">` +
      el("optisnap:schemaJsonLd", schemaLd) +
      el("optisnap:openGraph", og) +
      `</optisnap:CodeSnippets>`
  );
  /* --- registro e contesto editoriale: campi letti da Ispeziona --- */
  parts.push(el("optisnap:RecordId", meta.recordId || ""));
  parts.push(el("optisnap:ShortId", meta.shortId || ""));
  parts.push(el("optisnap:Typology", meta.typology || ""));
  parts.push(el("optisnap:RefUrl", meta.refUrl || ""));
  parts.push(el("optisnap:ImageRole", meta.role || ""));
  parts.push(channelBlocks(meta));

  // XMP packets are padded (before the closing processing instruction) so
  // in-place editors can modify metadata without shifting bytes.
  const head =
    `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n` +
    `<x:xmpmeta xmlns:x="adobe:ns:meta/">\n` +
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"\n` +
    ` xmlns:dc="http://purl.org/dc/elements/1.1/"\n` +
    ` xmlns:xmp="http://ns.adobe.com/xap/1.0/"\n` +
    ` xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"\n` +
    ` xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"\n` +
    ` xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/"\n` +
    ` xmlns:optisnap="https://optisnap.app/ns/1.0/">\n` +
    `<rdf:Description rdf:about="">\n` +
    parts.filter(Boolean).join("\n") +
    `\n</rdf:Description>\n</rdf:RDF>\n</x:xmpmeta>\n`;
  const tail = `<?xpacket end="w"?>`;
  let body = head;
  while (body.length % 4 !== 0 || body.length < 4096) body += "\n";
  return body + tail;
}

export { XMP_NS };
