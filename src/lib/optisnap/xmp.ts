import type { CreatorProfile, PhotoMeta } from "./types";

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
  const tagsOf = (t: string[]) =>
    t.length ? t.map((x) => `#${x.replace(/^#/, "")}`).join(" ") : "";
  const pin = p.pinterest;
  const yt = p.youtube;
  return {
    instagram: `${p.instagram.caption}\n${tagsOf(p.instagram.tags)}`.trim(),
    tiktok: `${p.tiktok.caption}\n${tagsOf(p.tiktok.tags)}`.trim(),
    facebook: `${p.facebook.caption}${p.facebook.tags.length ? `\n${tagsOf(p.facebook.tags)}` : ""}`.trim(),
    linkedin: `${p.linkedin.caption}\n${tagsOf(p.linkedin.tags)}`.trim(),
    pinterest: `${pin.title ? `Pin title: ${pin.title}\n` : ""}${pin.caption}\n${tagsOf(pin.tags)}${pin.altText ? `\nAlt text: ${pin.altText}` : ""}${pin.boardSuggestion ? `\nBoard: ${pin.boardSuggestion}` : ""}${pin.destinationLink ? `\nDestination: ${pin.destinationLink}` : ""}`.trim(),
    youtube: `${yt.title ? `Title: ${yt.title}\n` : ""}${yt.caption}\n${tagsOf(yt.tags)}${yt.destinationLink ? `\n${yt.destinationLink}` : ""}`.trim(),
  };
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
