import type { PlatformKey, SavedPhoto } from "./types";
import { computeScore } from "./score";

function csvCell(v: string | number | undefined | null): string {
  const s = v === undefined || v === null ? "" : String(v);
  return `"${s.replace(/"/g, '""')}"`;
}

function tagsOf(t: string[]): string {
  return t.map((x) => `#${x.replace(/^#/, "")}`).join(" ");
}

const HEADERS = [
  "original filename",
  "exported filename slug",
  "title",
  "alt text",
  "caption",
  "category",
  "keywords",
  "creator name",
  "creator website",
  "creator email",
  "copyright line",
  "reachability score",
  "Instagram caption and hashtags",
  "TikTok caption and hashtags",
  "Facebook caption and hashtags",
  "LinkedIn caption and hashtags",
  "Pinterest title",
  "Pinterest description and hashtags",
  "YouTube Shorts title",
  "YouTube Shorts description and tags",
  "schema snippet present",
  "Open Graph snippet present",
  "saved date",
];

function platCell(meta: SavedPhoto["meta"], key: PlatformKey): string {
  const p = meta.platformCopy[key];
  if (!p) return "";
  const tags = key === "youtube" ? p.tags.join(", ") : tagsOf(p.tags);
  return [p.caption, tags].filter((s) => s && s.trim()).join("\n");
}

export function buildManifestCsv(photos: SavedPhoto[]): string {
  const rows: string[] = [HEADERS.map(csvCell).join(",")];
  for (const ph of photos) {
    const m = ph.meta;
    const score = computeScore(m).score;
    const yt = m.platformCopy.youtube;
    rows.push(
      [
        ph.filename,
        m.slug,
        m.title,
        m.altText,
        m.caption,
        m.category,
        m.keywords.join(" | "),
        m.creatorName,
        m.website,
        m.email,
        m.copyright,
        score,
        platCell(m, "instagram"),
        platCell(m, "tiktok"),
        platCell(m, "facebook"),
        platCell(m, "linkedin"),
        m.platformCopy.pinterest?.title || "",
        [m.platformCopy.pinterest?.caption, tagsOf(m.platformCopy.pinterest?.tags || [])].filter(Boolean).join("\n"),
        yt?.title || "",
        [yt?.caption, yt?.tagsList ? `Tags: ${yt.tagsList}` : ""].filter(Boolean).join("\n"),
        "yes",
        "yes",
        new Date(ph.createdAt).toISOString().slice(0, 10),
      ]
        .map(csvCell)
        .join(",")
    );
  }
  // UTF-8 BOM so Excel opens it correctly
  return "\uFEFF" + rows.join("\r\n");
}

export function manifestFilename(): string {
  return `optisnap-manifest-${new Date().toISOString().slice(0, 10)}.csv`;
}
