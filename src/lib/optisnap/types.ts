export type PlatformKey =
  | "instagram"
  | "tiktok"
  | "facebook"
  | "linkedin"
  | "pinterest"
  | "youtube";

export interface PlatformCopy {
  /** Main caption / description text (no hashtags) */
  caption: string;
  /** Hashtags (no leading #) or plain tags for YouTube tags field */
  tags: string[];
  /** Pinterest: pin title / YouTube: video title */
  title?: string;
  /** Pinterest alt text */
  altText?: string;
  /** Pinterest board suggestion */
  boardSuggestion?: string;
  /** Pinterest destination link / YouTube link line */
  destinationLink?: string;
  /** YouTube: plain comma-separated tags list for the tags field */
  tagsList?: string;
}

export type MediaKind = "photo" | "video";

/** Blocco canale letto dall'XMP (optisnap:Channels): copia e tag per piattaforma. */
export interface ChannelBlock {
  channel: PlatformKey;
  name?: string;
  caption: string;
  hashtags: string[];
  altText?: string;
  format?: string;
  note?: string;
}

export interface PhotoMeta {
  title: string;
  altText: string;
  caption: string;
  slug: string;
  category: string;
  keywords: string[];
  creatorName: string;
  website: string;
  email: string;
  phone: string;
  location: string;
  copyright: string;
  platformCopy: Record<PlatformKey, PlatformCopy>;
  aiMode?: "ai" | "heuristic";
  generatedAt?: string;
  /* --- registro e contesto editoriale (patch Ispeziona) --- */
  /** identificativo di registro scritto nell'XMP (optisnap:RecordId) */
  recordId?: string;
  /** forma breve mostrata nell'interfaccia (optisnap:ShortId) */
  shortId?: string;
  /** tipologia editoriale (optisnap:Typology) */
  typology?: string;
  /** URL di riferimento (optisnap:RefUrl) */
  refUrl?: string;
  /** ruolo dell'immagine (optisnap:ImageRole) */
  role?: string;
}

export interface CreatorProfile {
  name: string;
  brand: string;
  website: string;
  email: string;
  phone: string;
  location: string;
  copyright: string;
  links: { label: string; url: string }[];
}

export type CleanupDays = 0 | 7 | 30 | 90; // 0 = never

export interface AppSettings {
  keepDays: CleanupDays;
}

export interface VerificationResult {
  at: string;
  found: boolean;
  passed: number;
  total: number;
  missing: string[];
}

export interface SavedPhoto {
  id: string;
  filename: string;
  mimeType: string;
  /** "video" per i file MP4/MOV salvati (default "photo"). */
  kind?: MediaKind;
  width?: number;
  height?: number;
  createdAt: number;
  keep: boolean;
  meta: PhotoMeta;
  verification?: VerificationResult;
  blob: Blob;
  /** Copia di sicurezza del file precedente alla riscrittura dei metadati (Ispeziona). */
  backupBlob?: Blob;
}

export interface ScoreItem {
  key: string;
  label: string;
  points: number;
  got: number;
  ok: boolean;
  hint?: string;
}

export interface ScoreResult {
  score: number;
  items: ScoreItem[];
}

export const DEFAULT_PROFILE: CreatorProfile = {
  name: "",
  brand: "",
  website: "",
  email: "",
  phone: "",
  location: "",
  copyright: "",
  links: [],
};

export const DEFAULT_SETTINGS: AppSettings = { keepDays: 30 };

export const CATEGORIES = [
  "Photography",
  "Portrait",
  "Nature",
  "Landscape",
  "Urban",
  "Architecture",
  "Food",
  "Product",
  "Travel",
  "Abstract",
  "Event",
  "Art",
] as const;
