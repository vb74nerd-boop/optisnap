import type { PhotoMeta, ScoreResult, ScoreItem } from "./types";
import { PLATFORMS } from "./platforms";

function okTagCount(tags: number, min: number, max: number): boolean {
  return tags >= min && tags <= max;
}

export function computeScore(meta: PhotoMeta): ScoreResult {
  const items: ScoreItem[] = [];

  // Title (15)
  const tLen = meta.title.trim().length;
  items.push({
    key: "title",
    label: "Title (40-70 chars)",
    points: 15,
    ok: tLen >= 40 && tLen <= 70,
    got: tLen >= 40 && tLen <= 70 ? 15 : tLen > 0 ? 8 : 0,
    hint: tLen < 40 ? `Only ${tLen} chars - aim for 40-70` : tLen > 70 ? `${tLen} chars - trim to 70` : undefined,
  });

  // Alt text (15)
  const aLen = meta.altText.trim().length;
  items.push({
    key: "alt",
    label: "Alt text (20-125 chars)",
    points: 15,
    ok: aLen >= 20 && aLen <= 125,
    got: aLen >= 20 && aLen <= 125 ? 15 : aLen > 0 ? 8 : 0,
    hint: aLen === 0 ? "Screen readers and search engines need it" : undefined,
  });

  // Slug (10)
  const slugOk = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(meta.slug);
  items.push({
    key: "slug",
    label: "Search-friendly file slug",
    points: 10,
    ok: slugOk && meta.slug.length > 3,
    got: slugOk && meta.slug.length > 3 ? 10 : 0,
    hint: "lowercase words joined by hyphens",
  });

  // Caption (10)
  const cLen = meta.caption.trim().length;
  items.push({
    key: "caption",
    label: "Descriptive caption (80+ chars)",
    points: 10,
    ok: cLen >= 80,
    got: cLen >= 80 ? 10 : cLen > 0 ? 5 : 0,
  });

  // Keywords (15)
  const kw = meta.keywords.length;
  items.push({
    key: "keywords",
    label: "Keywords (5-15)",
    points: 15,
    ok: kw >= 5 && kw <= 15,
    got: kw >= 5 && kw <= 15 ? 15 : kw > 0 ? 7 : 0,
    hint: kw < 5 ? "Add more keyword variations" : undefined,
  });

  // Creator & rights (10)
  const rightsOk = !!meta.creatorName && (!!meta.copyright || !!meta.website);
  items.push({
    key: "rights",
    label: "Creator + copyright credit",
    points: 10,
    ok: rightsOk,
    got: rightsOk ? 10 : meta.creatorName ? 5 : 0,
    hint: rightsOk ? undefined : "Fill your creator profile so every export carries credit",
  });

  // Category (5)
  items.push({
    key: "category",
    label: "Category set",
    points: 5,
    ok: !!meta.category,
    got: meta.category ? 5 : 0,
  });

  // Platform copy (20): weight per platform, checked against rules
  const weights: Record<string, number> = {
    instagram: 5,
    tiktok: 3,
    facebook: 3,
    linkedin: 3,
    pinterest: 3,
    youtube: 3,
  };
  for (const p of PLATFORMS) {
    const copy = meta.platformCopy[p.key];
    const capLen = (copy?.caption || "").trim().length;
    const tagsOk = okTagCount(copy?.tags.length || 0, p.tagsMin, p.tagsMax);
    const withinRange = capLen >= p.captionMin && capLen <= p.captionMax;
    const platOk = !!copy && withinRange && tagsOk;
    items.push({
      key: `plat-${p.key}`,
      label: `${p.name} copy in-range`,
      points: weights[p.key],
      ok: platOk,
      got: platOk ? weights[p.key] : copy && (capLen > 0 || copy.tags.length > 0) ? Math.round(weights[p.key] / 2) : 0,
      hint: copy
        ? withinRange
          ? tagsOk
            ? undefined
            : `${copy.tags.length} tags (need ${p.tagsMin}-${p.tagsMax})`
          : `${capLen} chars (rule: ${p.captionMin}-${p.captionMax})`
        : "Generate copy for this platform",
    });
  }

  const score = Math.min(
    100,
    items.reduce((n, it) => n + it.got, 0)
  );
  return { score, items };
}
