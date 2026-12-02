import { DEFAULT_PROFILE, DEFAULT_SETTINGS, type AppSettings, type CreatorProfile } from "./types";

const PROFILE_KEY = "optisnap.profile.v1";
const SETTINGS_KEY = "optisnap.settings.v1";

export function loadProfile(): CreatorProfile {
  if (typeof window === "undefined") return DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    return { ...DEFAULT_PROFILE, ...(JSON.parse(raw) as CreatorProfile) };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(p: CreatorProfile): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked - profile stays in memory for this session */
  }
}

export function loadSettings(): AppSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as AppSettings) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: AppSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function contactFromProfile(p: CreatorProfile) {
  return {
    creatorName: p.brand ? `${p.name}${p.brand ? ` (${p.brand})` : ""}`.trim() : p.name,
    website: p.website,
    email: p.email,
    phone: p.phone,
    location: p.location,
    copyright: p.copyright || (p.name ? `\u00A9 ${new Date().getFullYear()} ${p.brand || p.name}. All rights reserved.` : ""),
  };
}
