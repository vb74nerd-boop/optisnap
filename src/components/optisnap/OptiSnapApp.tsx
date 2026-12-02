"use client";

/**
 * Shell dell'applicazione OptiSnap: navigazione a cinque sezioni
 * (Studio, Batch, Library, Ispeziona, Profile), stato condiviso di
 * profilo, impostazioni e libreria, pulizia automatica all'avvio.
 * La sezione "Ispeziona" riceve l'eventuale foto selezionata dalla
 * Library tramite initialPhotoId e la apre direttamente.
 */
import { useCallback, useEffect, useState } from "react";
import { Camera, Layers, UserRound, Images, ScanSearch, Sparkles } from "lucide-react";

import { savePhoto, listPhotos, runCleanup } from "@/lib/optisnap/db";
import { loadProfile, loadSettings, saveProfile, saveSettings } from "@/lib/optisnap/store";
import type { AppSettings, CreatorProfile, SavedPhoto } from "@/lib/optisnap/types";

import { StudioView } from "./StudioView";
import { LibraryView } from "./LibraryView";
import { BatchView } from "./BatchView";
import { ProfileView } from "./ProfileView";
import { InspectorView } from "./InspectorView";
import { Button } from "@/components/ui/button";

type View = "studio" | "library" | "batch" | "inspect" | "profile";

const NAV: { key: View; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "studio", label: "Studio", icon: Camera },
  { key: "batch", label: "Batch", icon: Layers },
  { key: "library", label: "Library", icon: Images },
  { key: "inspect", label: "Ispeziona", icon: ScanSearch },
  { key: "profile", label: "Profile", icon: UserRound },
];

export function OptiSnapApp() {
  const [view, setView] = useState<View>("studio");
  const [profile, setProfile] = useState<CreatorProfile>({ name: "", brand: "", website: "", email: "", phone: "", location: "", copyright: "", links: [] });
  const [settings, setSettings] = useState<AppSettings>({ keepDays: 30 });
  const [photos, setPhotos] = useState<SavedPhoto[]>([]);
  const [cleanupNotice, setCleanupNotice] = useState<{ removed: number; days: number } | null>(null);
  const [inspectPreset, setInspectPreset] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const p = loadProfile();
      const s = loadSettings();
      const report = await runCleanup(s.keepDays);
      if (!alive) return;
      setProfile(p);
      setSettings(s);
      if (report.removed > 0) {
        setCleanupNotice({ removed: report.removed, days: s.keepDays });
      }
      const all = await listPhotos();
      if (!alive) return;
      setPhotos(all);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const handleProfileChange = useCallback((p: CreatorProfile) => {
    setProfile(p);
    saveProfile(p);
  }, []);

  const handleSettingsChange = useCallback((s: AppSettings) => {
    setSettings(s);
    saveSettings(s);
  }, []);

  const handleSavedToLibrary = useCallback((photo: SavedPhoto) => {
    void savePhoto(photo);
    setPhotos((prev) => [photo, ...prev]);
  }, []);

  const handleDelete = useCallback((id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleUpdate = useCallback((updated: SavedPhoto) => {
    setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }, []);

  const handleInspect = useCallback((id: string) => {
    setInspectPreset(id);
    setView("inspect");
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-background via-background to-[oklch(0.14_0.03_245)]">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg bg-white shadow-sm">
              <img src="/optisnap-icon.svg" alt="OptiSnap logo" className="h-10 w-10 object-contain" />
            </span>
            <div>
              <p className="font-bold leading-tight tracking-tight">
                Opti<span className="text-primary">Snap</span>
              </p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Photo metadata manager</p>
            </div>
          </div>
          <nav className="flex flex-1 flex-wrap items-center gap-1.5" aria-label="Main navigation">
            {NAV.map((n) => {
              const Icon = n.icon;
              return (
                <Button
                  key={n.key}
                  variant={view === n.key ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setView(n.key)}
                  aria-current={view === n.key ? "page" : undefined}
                  data-testid={`nav-${n.key}`}
                >
                  <Icon className="mr-1.5 h-4 w-4" />
                  {n.label}
                </Button>
              );
            })}
          </nav>
          <p className="hidden items-center gap-1.5 text-xs text-muted-foreground lg:flex">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
            metadata embedded in every export
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6" data-testid="main">
        {cleanupNotice && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
            <span>
              Library cleanup removed {cleanupNotice.removed} photo{cleanupNotice.removed === 1 ? "" : "s"} older than{" "}
              {cleanupNotice.days} days.
            </span>
            <Button variant="ghost" size="sm" onClick={() => setCleanupNotice(null)}>
              Dismiss
            </Button>
          </div>
        )}

        {view === "studio" && (
          <>
            <SectionTitle
              title="Studio"
              sub="Upload a photo or a video, get search-ready metadata, platform caption sets and an export with the metadata embedded inside the file itself."
            />
            <StudioView profile={profile} onSavedToLibrary={handleSavedToLibrary} />
          </>
        )}
        {view === "batch" && (
          <>
            <SectionTitle
              title="Batch"
              sub="Queue many photos, analyze them one by one, then export everything as a ZIP with an embedded-metadata CSV manifest — or save all to the library."
            />
            <BatchView profile={profile} onSavedToLibrary={handleSavedToLibrary} />
          </>
        )}
        {view === "library" && (
          <>
            <SectionTitle
              title="Library"
              sub="Your saved photos and videos with their metadata, integrity badges, re-export and auto-cleanup controls."
            />
            <LibraryView photos={photos} profile={profile} onDelete={handleDelete} onUpdate={handleUpdate} onInspect={handleInspect} />
          </>
        )}
        {view === "inspect" && (
          <>
            <SectionTitle
              title="Ispeziona file"
              sub="Leggi i metadati incorporati (EXIF, IPTC, XMP, tag video) di una foto o di un video, correggili e riscrivili nel file con copia di sicurezza."
            />
            <InspectorView
              initialPhotoId={inspectPreset}
              onConsumePreset={() => setInspectPreset(null)}
            />
          </>
        )}
        {view === "profile" && (
          <>
            <SectionTitle
              title="Profile & settings"
              sub="Your creator credit travels with every export, and cleanup keeps the library tidy."
            />
            <ProfileView
              profile={profile}
              settings={settings}
              onProfileChange={handleProfileChange}
              onSettingsChange={handleSettingsChange}
            />
          </>
        )}
      </main>

      <footer className="mt-auto border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-6">
          <span>OptiSnap — make every photo findable.</span>
          <span>Photos stay on your device · XMP embedded on export</span>
        </div>
      </footer>
    </div>
  );
}

function SectionTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{sub}</p>
    </div>
  );
}
