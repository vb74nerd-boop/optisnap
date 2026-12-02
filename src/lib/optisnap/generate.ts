import type { PhotoMeta } from "./types";
import { generatePlatformCopy } from "./platforms";

const CATEGORY_MAP: { cat: string; words: string[] }[] = [
  { cat: "Portrait", words: ["portrait", "face", "person", "model", "headshot", "people"] },
  { cat: "Nature", words: ["nature", "forest", "tree", "leaf", "flower", "garden", "mountain", "wildlife", "bird"] },
  { cat: "Landscape", words: ["landscape", "sunset", "sunrise", "valley", "lake", "sea", "ocean", "sky", "horizon"] },
  { cat: "Urban", words: ["city", "street", "urban", "tokyo", "paris", "downtown", "traffic", "neon"] },
  { cat: "Architecture", words: ["architecture", "building", "facade", "tower", "bridge", "window", "concrete"] },
  { cat: "Food", words: ["food", "coffee", "cake", "meal", "dinner", "breakfast", "drink", "menu", "restaurant"] },
  { cat: "Product", words: ["product", "packaging", "bottle", "watch", "shoe", "gadget", "studio"] },
  { cat: "Travel", words: ["travel", "trip", "journey", "vacation", "airport", "road", "adventure"] },
  { cat: "Event", words: ["event", "wedding", "party", "concert", "festival", "conference"] },
  { cat: "Art", words: ["art", "abstract", "texture", "pattern", "color", "paint"] },
];

function titleCase(s: string): string {
  return s
    .split(/\s+/)
    .map((w) => (w.length > 2 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ")
    .trim();
}

export function guessCategory(text: string): string {
  const tokens = new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  for (const { cat, words } of CATEGORY_MAP) {
    if (words.some((w) => tokens.has(w))) return cat;
  }
  return "Photography";
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export interface Suggestions {
  title: string;
  altText: string;
  caption: string;
  slug: string;
  category: string;
  keywords: string[];
}

/** Deterministic, offline-safe metadata suggestions built from the filename. */
export function heuristicSuggestions(filename: string): Suggestions {
  const stem = filename.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  const words = stem.split(" ").filter(Boolean);
  const title = titleCase(words.join(" ")) || "Untitled photo";
  const cat = guessCategory(stem);
  const kwSet = new Set<string>();
  for (const w of words) {
    const lw = w.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (lw.length > 2 && !/^\d+$/.test(lw)) kwSet.add(lw);
  }
  kwSet.add(cat.toLowerCase());
  kwSet.add("photography");
  if (kwSet.size < 8) ["photo", "creative", "detail", "light"].forEach((k) => kwSet.add(k));
  const keywords = Array.from(kwSet).slice(0, 12);
  const primary = keywords[0];
  const altText = `${cat} photo of ${title.toLowerCase()}, featuring ${keywords.slice(0, 3).join(", ")}`.slice(0, 125);
  const caption = `${title} - a ${cat.toLowerCase()} frame built around ${primary}. The composition leans on ${keywords.slice(1, 3).join(" and ") || "natural light"} to guide the eye. Shot to read clearly in search results and social feeds alike.`;
  return {
    title: title.slice(0, 70),
    altText,
    caption,
    slug: slugify(title),
    category: cat,
    keywords,
  };
}

export interface FullMetaInput {
  filename: string;
  profile?: Partial<PhotoMeta>;
}

export function buildFullMeta(
  suggestions: Suggestions,
  contact: { creatorName?: string; website?: string; email?: string; phone?: string; location?: string; copyright?: string }
): PhotoMeta {
  const meta: PhotoMeta = {
    title: suggestions.title,
    altText: suggestions.altText,
    caption: suggestions.caption,
    slug: suggestions.slug,
    category: suggestions.category,
    keywords: suggestions.keywords,
    creatorName: contact.creatorName || "",
    website: contact.website || "",
    email: contact.email || "",
    phone: contact.phone || "",
    location: contact.location || "",
    copyright: contact.copyright || "",
    platformCopy: {} as PhotoMeta["platformCopy"],
    aiMode: "heuristic",
    generatedAt: new Date().toISOString(),
  };
  meta.platformCopy = generatePlatformCopy(meta);
  return meta;
}
