import type { PlatformCopy, PlatformKey, PhotoMeta } from "./types";

export interface PlatformConfig {
  key: PlatformKey;
  name: string;
  rules: string[];
  captionMin: number;
  captionMax: number;
  tagsMin: number;
  tagsMax: number;
  /** what the counter counts */
  counters: ("caption" | "tags" | "title" | "altText" | "tagsList")[];
}

export const PLATFORMS: PlatformConfig[] = [
  {
    key: "instagram",
    name: "Instagram",
    rules: [
      "Hook: first 125 characters carry the stop-scroll line",
      "Blank line after the hook, then 3-4 short body sentences",
      "8-12 hashtags, all at the end of the caption",
      "Do not put links in the caption - put them in bio or Story",
    ],
    captionMin: 80,
    captionMax: 2200,
    tagsMin: 8,
    tagsMax: 12,
    counters: ["caption", "tags"],
  },
  {
    key: "tiktok",
    name: "TikTok",
    rules: [
      "80-150 characters total - punchy, not a blog post",
      "The first five words are the hook",
      "3-5 hashtags",
    ],
    captionMin: 80,
    captionMax: 150,
    tagsMin: 3,
    tagsMax: 5,
    counters: ["caption", "tags"],
  },
  {
    key: "facebook",
    name: "Facebook",
    rules: [
      "Friendly, conversational tone",
      "End with a question to invite comments",
      "0-2 hashtags maximum",
    ],
    captionMin: 60,
    captionMax: 2000,
    tagsMin: 0,
    tagsMax: 2,
    counters: ["caption", "tags"],
  },
  {
    key: "linkedin",
    name: "LinkedIn",
    rules: [
      "Open with an insight, not a sales line",
      "Line break, then 3 supporting bullet points",
      "3-5 industry hashtags",
      "Links belong in the first comment, not the post body",
    ],
    captionMin: 120,
    captionMax: 3000,
    tagsMin: 3,
    tagsMax: 5,
    counters: ["caption", "tags"],
  },
  {
    key: "pinterest",
    name: "Pinterest",
    rules: [
      "Pin title: up to 100 chars, main keyword in the first 40",
      "Description: 200-500 chars, keyword-first, ends with a click-through call to action",
      "Alt text: up to 500 chars, literal image description",
      "5-10 hashtags; every Pin needs a destination link",
    ],
    captionMin: 200,
    captionMax: 500,
    tagsMin: 5,
    tagsMax: 10,
    counters: ["title", "caption", "tags", "altText"],
  },
  {
    key: "youtube",
    name: "YouTube Shorts",
    rules: [
      "Title: up to 100 chars, main keyword, optionally #Shorts",
      "First 150 characters of the description carry the hook (above the fold)",
      "Exactly 3-5 hashtags - only the first 3 ever show",
      "Tags list stays within the 500-character budget",
    ],
    captionMin: 150,
    captionMax: 5000,
    tagsMin: 3,
    tagsMax: 5,
    counters: ["title", "caption", "tags", "tagsList"],
  },
];

export const PLATFORM_MAP: Record<PlatformKey, PlatformConfig> = Object.fromEntries(
  PLATFORMS.map((p) => [p.key, p])
) as Record<PlatformKey, PlatformConfig>;

/* ---------------------------------------------- tag helpers */

function tagify(words: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words) {
    const t = w
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "");
    if (t.length > 1 && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
    if (out.length >= max) break;
  }
  return out;
}

const GENERIC_TAGS = [
  "photography",
  "photooftheday",
  "visualstorytelling",
  "creativephotography",
  "photo",
  "picoftheday",
  "shotoncamera",
  "imagery",
];

const PRO_TAGS = ["photography", "creativeindustry", "visualcontent", "branding", "digitalcontent"];

const CATEGORY_BOARDS: Record<string, string> = {
  Portrait: "Portraits & People",
  Nature: "Nature Photography",
  Landscape: "Landscapes & Scenery",
  Urban: "Urban & Street",
  Architecture: "Architecture & Design",
  Food: "Food Photography",
  Product: "Product Shots",
  Travel: "Travel Inspiration",
  Abstract: "Abstract Art",
  Event: "Event Highlights",
  Art: "Art & Creativity",
  Photography: "Photography Ideas",
};

const FACEBOOK_QUESTIONS = [
  "What do you think of this one?",
  "Have you captured something similar?",
  "Which detail catches your eye first?",
  "Would this look good on your wall?",
];

/* ---------------------------------------------- generators */

export function generatePlatformCopy(meta: PhotoMeta): Record<PlatformKey, PlatformCopy> {
  const title = meta.title || meta.slug || "Untitled photo";
  const kws = meta.keywords.length ? meta.keywords : [meta.category.toLowerCase(), "photography"];
  const primary = kws[0];
  const kwPhrase = kws.slice(0, 3).join(", ");
  const site = meta.website?.replace(/\/$/, "");

  // Instagram
  const igHook = `${title} - ${kwPhrase}`.slice(0, 125);
  const igBody = meta.caption || `A closer look at ${kwPhrase.toLowerCase()} in this ${meta.category.toLowerCase()} shot.`;
  const igTags = tagify([...kws, ...GENERIC_TAGS], 12);
  const instagram: PlatformCopy = {
    caption: `${igHook}\n\n${igBody}\n\nSave this one if it speaks to you.`,
    tags: igTags.slice(0, 12),
  };

  // TikTok
  const ttCore = `${title.split(" ").slice(0, 5).join(" ")} - this is your sign to look closer.`;
  const ttCaption = (ttCore + ` ${kwPhrase} energy.`).slice(0, 150);
  const tiktok: PlatformCopy = {
    caption: ttCaption.length >= 80 ? ttCaption : `${ttCaption} ${kwPhrase} in focus.`.slice(0, 150),
    tags: tagify([...kws, "photography", "visualart", "fyp"], 5),
  };

  // Facebook
  const fbQuestion = FACEBOOK_QUESTIONS[(title.length + meta.keywords.length) % FACEBOOK_QUESTIONS.length];
  const facebook: PlatformCopy = {
    caption: `We loved capturing this one.\n\n${(meta.caption || `${title} - a fresh frame from our latest ${meta.category.toLowerCase()} session.`).slice(0, 600)}\n\n${fbQuestion}`,
    tags: meta.keywords.length ? tagify(kws, 2) : [],
  };

  // LinkedIn
  const liBullets = kws.slice(0, 3).map((k) => `• ${k.charAt(0).toUpperCase() + k.slice(1)}: captured with intent, not by accident.`);
  const linkedin: PlatformCopy = {
    caption: `An insight from this shoot: strong ${meta.category.toLowerCase()} imagery starts before the shutter clicks.\n\n${liBullets.join("\n")}\n\nConsistent, well-described images are how visual work gets found - and credited.\n\n${site ? `See more: ${site} (link in first comment)` : ""}`.trim(),
    tags: tagify([...kws.slice(0, 2), ...PRO_TAGS], 5),
  };

  // Pinterest
  const pinTitleBase = `${primary.charAt(0).toUpperCase() + primary.slice(1)} - ${title}`;
  const pinTitle = pinTitleBase.length > 100 ? pinTitleBase.slice(0, 97) + "..." : pinTitleBase;
  const pinDescBase = `${kws.slice(0, 2).join(" and ")} - ${meta.caption || title}. A ${meta.category.toLowerCase()} image described and credited for easy discovery. Click through to see the full story on our site.`;
  const pinterest: PlatformCopy = {
    title: pinTitle,
    caption: pinDescBase.length < 200
      ? `${pinDescBase} ${kws.slice(3, 6).join(", ")} captured in natural detail, ready to inspire your next idea. Click through to see more.`.slice(0, 500)
      : pinDescBase.slice(0, 500),
    tags: tagify(kws, 10).length >= 5 ? tagify(kws, 10) : tagify([...kws, ...GENERIC_TAGS], 10),
    altText: (meta.altText || `${meta.category} photo: ${title}`).slice(0, 500),
    boardSuggestion: CATEGORY_BOARDS[meta.category] || "Photography Ideas",
    destinationLink: site || "",
  };

  // YouTube Shorts
  const ytTitleBase = `${title} #Shorts`;
  const youtube: PlatformCopy = {
    title: ytTitleBase.length <= 100 ? ytTitleBase : title.slice(0, 100),
    caption: `${title} - ${kwPhrase}. ${(meta.caption || "").slice(0, 300)}${site ? `\nMore: ${site}` : ""}`.slice(0, 5000),
    tags: (() => {
      const t = tagify([...kws, "shorts"], 5);
      return t.length >= 3 ? t : tagify([...kws, "shorts", "photography", "visualart"], 5);
    })(),
    tagsList: kws.slice(0, 10).join(", ").slice(0, 500),
    destinationLink: site ? `More: ${site}` : "",
  };

  return { instagram, tiktok, facebook, linkedin, pinterest, youtube };
}

export function copyToClipboardText(copy: PlatformCopy, key: PlatformKey): string {
  const tags = copy.tags.map((t) => `#${t.replace(/^#/, "")}`).join(" ");
  if (key === "pinterest") {
    return [copy.title, "", copy.caption, "", tags, `Alt text: ${copy.altText || ""}`, `Board: ${copy.boardSuggestion || ""}`, copy.destinationLink ? `Destination: ${copy.destinationLink}` : ""].filter((l) => l !== undefined).join("\n");
  }
  if (key === "youtube") {
    return [copy.title, "", copy.caption, "", tags, copy.destinationLink || ""].filter(Boolean).join("\n");
  }
  if (key === "facebook") return tags ? `${copy.caption}\n\n${tags}` : copy.caption;
  return `${copy.caption}\n\n${tags}`;
}
