"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { v4 as uuid } from "uuid";
import {
  Camera,
  Download,
  ImagePlus,
  RefreshCw,
  Save,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";

import { PLATFORMS } from "@/lib/optisnap/platforms";
import { computeScore } from "@/lib/optisnap/score";
import { heuristicSuggestions, buildFullMeta, slugify } from "@/lib/optisnap/generate";
import {
  embedAndBuildExport,
  makeEmbeddable,
  downloadBlob,
  type EmbeddableImage,
} from "@/lib/optisnap/embed";
import { contactFromProfile } from "@/lib/optisnap/store";
import type { CreatorProfile, PhotoMeta, PlatformCopy, SavedPhoto, VerificationResult } from "@/lib/optisnap/types";
import { CATEGORIES } from "@/lib/optisnap/types";

import { PlatformCard } from "./PlatformCard";
import { CodeTabs } from "./CodeTabs";
import { CharCount, ScoreRing, VerifyBadge } from "./bits";

interface StudioPhoto {
  id: string;
  file: File;
  baseName: string;
  thumbUrl: string;
  image?: EmbeddableImage;
  meta?: PhotoMeta;
  status: "loading" | "ready" | "error";
  verification?: VerificationResult;
  exportedAs?: string;
}

export function StudioView({
  profile,
  onSavedToLibrary,
}: {
  profile: CreatorProfile;
  onSavedToLibrary: (photo: SavedPhoto) => void;
}) {
  const [photos, setPhotos] = useState<StudioPhoto[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [exporting, setExporting] = useState(false);
  const busyRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const active = photos.find((p) => p.id === activeId) || null;
  const contact = useMemo(() => contactFromProfile(profile), [profile]);
  const score = useMemo(() => (active?.meta ? computeScore(active.meta) : null), [active]);

  const updatePhoto = useCallback((id: string, patch: Partial<StudioPhoto>) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);

  const analyze = useCallback(
    async (photo: StudioPhoto, contact: ReturnType<typeof contactFromProfile>) => {
      updatePhoto(photo.id, { status: "loading" });
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename: photo.file.name, contact }),
        });
        if (res.ok) {
          const data = (await res.json()) as { mode: string; meta: PhotoMeta };
          updatePhoto(photo.id, { meta: data.meta, status: "ready" });
          return;
        }
        throw new Error(`API ${res.status}`);
      } catch {
        // offline-safe fallback: local heuristic generator
        const meta = buildFullMeta(heuristicSuggestions(photo.file.name), contact);
        updatePhoto(photo.id, { meta, status: "ready" });
      }
    },
    [updatePhoto]
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      const accepted = files.filter((f) => f.type.startsWith("image/"));
      if (!accepted.length) {
        toast.error("Only image files can be optimized");
        return;
      }
      const entries: StudioPhoto[] = accepted.map((f) => ({
        id: uuid(),
        file: f,
        baseName: f.name.replace(/\.[a-z0-9]+$/i, ""),
        thumbUrl: URL.createObjectURL(f),
        status: "loading" as const,
      }));
      setPhotos((prev) => [...prev, ...entries]);
      setActiveId((cur) => cur ?? entries[0].id);
      for (const entry of entries) {
        try {
          const image = await makeEmbeddable(entry.file);
          updatePhoto(entry.id, { image });
        } catch {
          updatePhoto(entry.id, { status: "error" });
          toast.error(`Could not decode ${entry.file.name}`);
        }
        await analyze(entry, contact);
      }
    },
    [analyze, contact, updatePhoto]
  );

  const regenerate = useCallback(async () => {
    if (!active) return;
    await analyze(active, contact);
    toast.success("Metadata regenerated");
  }, [active, analyze, contact]);

  const updateMeta = useCallback(
    (patch: Partial<PhotoMeta>) => {
      if (!active?.meta) return;
      updatePhoto(active.id, { meta: { ...active.meta, ...patch } });
    },
    [active, updatePhoto]
  );

  const updatePlatformCopy = useCallback(
    (key: string, copy: PlatformCopy) => {
      if (!active?.meta) return;
      updatePhoto(active.id, {
        meta: {
          ...active.meta,
          platformCopy: { ...active.meta.platformCopy, [key]: copy },
        },
      });
    },
    [active, updatePhoto]
  );

  const doExport = useCallback(
    async (opts: { download: boolean }): Promise<{ result?: Awaited<ReturnType<typeof embedAndBuildExport>> }> => {
      if (!active?.meta || !active.image) {
        toast.error("Wait for the photo to finish analyzing");
        return {};
      }
      if (busyRef.current) return {};
      busyRef.current = true;
      setExporting(true);
      try {
        const result = await embedAndBuildExport(active.image, active.meta, active.baseName);
        updatePhoto(active.id, { verification: result.verification, exportedAs: result.filename });
        if (opts.download) downloadBlob(result.blob, result.filename);
        return { result };
      } finally {
        busyRef.current = false;
        setExporting(false);
      }
    },
    [active, updatePhoto]
  );

  const handleExport = useCallback(async () => {
    const { result } = await doExport({ download: true });
    if (!result) return;
    const v = result.verification;
    if (!v.found) toast.error("Export finished but no metadata was embedded");
    else if (v.passed === v.total)
      toast.success(`Exported ${result.filename} — metadata embedded (${v.passed}/${v.total} fields verified)`);
    else toast.warning(`Exported ${result.filename} — ${v.passed}/${v.total} fields verified, missing: ${v.missing.join(", ")}`);
  }, [doExport]);

  const handleSave = useCallback(async () => {
    const { result } = await doExport({ download: false });
    if (!result || !active?.meta) return;
    const saved: SavedPhoto = {
      id: uuid(),
      filename: active.file.name,
      mimeType: result.mimeType,
      width: active.image?.width,
      height: active.image?.height,
      createdAt: Date.now(),
      keep: false,
      meta: active.meta,
      verification: result.verification,
      blob: result.blob,
    };
    onSavedToLibrary(saved);
    toast.success(`Saved ${saved.filename} to library with metadata embedded`);
  }, [active, doExport, onSavedToLibrary]);

  // cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.thumbUrl));
    };
  }, []);

  const profileReady = !!(profile.name || profile.brand);

  return (
    <div className="space-y-6">
      {/* Upload zone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload photos"
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void addFiles(Array.from(e.dataTransfer.files));
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
          dragOver ? "border-primary bg-primary/10" : "border-border hover:border-primary/50 hover:bg-muted/30"
        }`}
      >
        <ImagePlus className="h-10 w-10 text-primary" aria-hidden />
        <div>
          <p className="font-medium">Drop photos here, or click to browse</p>
          <p className="mt-1 text-sm text-muted-foreground">
            JPG, PNG, WebP and more · multiple files welcome · metadata is embedded into the image itself on export
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void addFiles(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
      </div>

      {!profileReady && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-300">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Your creator profile is empty. Fill it in under <strong>Profile</strong> so every export carries your name,
            website, copyright and contact fields.
          </span>
        </div>
      )}

      {/* Film strip */}
      {photos.length > 0 && (
        <div className="flex gap-3 overflow-x-auto pb-2" data-testid="film-strip">
          {photos.map((p) => (
            <button
              key={p.id}
              onClick={() => setActiveId(p.id)}
              className={`relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                p.id === activeId ? "border-primary" : "border-transparent opacity-70 hover:opacity-100"
              }`}
              aria-label={`Select ${p.file.name}`}
              aria-pressed={p.id === activeId}
            >
              <img src={p.thumbUrl} alt={p.file.name} className="h-full w-full object-cover" />
              {p.status === "loading" && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/60">
                  <RefreshCw className="h-4 w-4 animate-spin" aria-hidden />
                </span>
              )}
              {p.status === "error" && (
                <span className="absolute inset-0 flex items-center justify-center bg-destructive/70">
                  <TriangleAlert className="h-4 w-4" aria-hidden />
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Editor */}
      {active && active.meta && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
          {/* Left: preview + score */}
          <div className="space-y-4">
            <Card>
              <CardContent className="p-4 space-y-3">
                {active.image && (
                  <img
                    src={active.thumbUrl}
                    alt={active.meta.altText || active.file.name}
                    className="max-h-64 w-full rounded-md object-cover"
                  />
                )}
                <div className="flex items-center gap-4">
                  <ScoreRing score={score?.score || 0} />
                  <div className="flex-1 space-y-1 text-xs">
                    {score?.items
                      .filter((i) => !i.ok && i.got < i.points)
                      .slice(0, 5)
                      .map((i) => (
                        <p key={i.key} className="text-muted-foreground">
                          <span className="text-amber-400">{i.label}</span>
                          {i.hint ? ` — ${i.hint}` : ""}
                        </p>
                      ))}
                    {score?.score === 100 && <p className="text-primary">Fully optimized.</p>}
                  </div>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {active.file.name}
                  {active.image ? ` · ${active.image.width}×${active.image.height}px` : ""}
                  {active.image?.converted ? " · will export as JPG" : ""}
                </p>
                {active.meta.aiMode && (
                  <Badge variant="secondary">
                    {active.meta.aiMode === "ai" ? "AI suggestions" : "Smart defaults"}
                  </Badge>
                )}
                {active.verification && <VerifyBadge v={active.verification} />}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button onClick={handleExport} disabled={exporting} data-testid="export-btn">
                    <Download className="mr-2 h-4 w-4" /> Apply &amp; export
                  </Button>
                  <Button variant="outline" onClick={handleSave} disabled={exporting} data-testid="save-btn">
                    <Save className="mr-2 h-4 w-4" /> Save to library
                  </Button>
                  <Button variant="ghost" size="sm" onClick={regenerate} className="col-span-2" data-testid="regen-btn">
                    <Sparkles className="mr-2 h-4 w-4" /> Regenerate suggestions
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right: fields + platforms + code */}
          <div className="space-y-6">
            <Card>
              <CardContent className="p-6 space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="meta-title">Title</Label>
                      <CharCount len={active.meta.title.length} min={40} max={70} />
                    </div>
                    <Input
                      id="meta-title"
                      value={active.meta.title}
                      onChange={(e) => updateMeta({ title: e.target.value })}
                      data-testid="meta-title"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="meta-slug">File slug</Label>
                    </div>
                    <Input
                      id="meta-slug"
                      value={active.meta.slug}
                      onChange={(e) => updateMeta({ slug: slugify(e.target.value) })}
                      data-testid="meta-slug"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="meta-alt">Alt text</Label>
                    <CharCount len={active.meta.altText.length} min={20} max={125} />
                  </div>
                  <Textarea
                    id="meta-alt"
                    rows={2}
                    value={active.meta.altText}
                    onChange={(e) => updateMeta({ altText: e.target.value })}
                    data-testid="meta-alt"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="meta-caption">Caption</Label>
                    <CharCount len={active.meta.caption.length} hideMin />
                  </div>
                  <Textarea
                    id="meta-caption"
                    rows={3}
                    value={active.meta.caption}
                    onChange={(e) => updateMeta({ caption: e.target.value })}
                    data-testid="meta-caption"
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="meta-category">Category</Label>
                    <select
                      id="meta-category"
                      value={active.meta.category}
                      onChange={(e) => updateMeta({ category: e.target.value })}
                      className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
                      data-testid="meta-category"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c} className="bg-card text-foreground">
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="meta-keywords">Keywords ({active.meta!.keywords.length}, keep 5-15)</Label>
                    <KeywordInput
                      keywords={active.meta!.keywords}
                      onAdd={(k) => updateMeta({ keywords: [...active.meta!.keywords, k] })}
                      onRemove={(k) => updateMeta({ keywords: active.meta!.keywords.filter((x) => x !== k) })}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5" data-testid="keyword-chips">
                  {active.meta!.keywords.map((k) => (
                    <Badge key={k} variant="secondary" className="gap-1 pr-1">
                      {k}
                      <button
                        onClick={() => updateMeta({ keywords: active.meta!.keywords.filter((x) => x !== k) })}
                        aria-label={`Remove keyword ${k}`}
                        className="rounded-full p-0.5 hover:bg-destructive/30"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Creator credit goes on every export:{" "}
                  <span className="text-foreground">{contact.creatorName || "not set"}</span>
                  {contact.website ? ` · ${contact.website}` : ""} · edit in Profile
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <h3 className="mb-3 flex items-center gap-2 font-semibold">
                  <Camera className="h-4 w-4 text-primary" /> Platform-ready captions
                </h3>
                <Tabs defaultValue="instagram">
                  <TabsList className="flex h-auto flex-wrap">
                    {PLATFORMS.map((p) => (
                      <TabsTrigger key={p.key} value={p.key} className="text-xs sm:text-sm">
                        {p.name}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {PLATFORMS.map((p) => (
                    <TabsContent key={p.key} value={p.key} className="mt-4">
                      <PlatformCard
                        platformKey={p.key}
                        meta={active.meta!}
                        onChange={(copy) => updatePlatformCopy(p.key, copy)}
                      />
                    </TabsContent>
                  ))}
                </Tabs>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <h3 className="mb-3 font-semibold">Search engine code snippets</h3>
                <CodeTabs meta={active.meta} />
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {photos.length > 0 && !active?.meta && active?.status === "loading" && (
        <Card>
          <CardContent className="p-6 space-y-3">
            <p className="text-sm text-muted-foreground">Analyzing {active.file.name}…</p>
            <Progress value={66} className="h-2" />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function KeywordInput({
  keywords,
  onAdd,
  onRemove,
}: {
  keywords: string[];
  onAdd: (k: string) => void;
  onRemove: (k: string) => void;
}) {
  const [val, setVal] = useState("");
  return (
    <div className="flex gap-2">
      <Input
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const k = val.trim().toLowerCase().replace(/[^a-z0-9\s-]/g, "");
            if (k && !keywords.includes(k)) onAdd(k);
            setVal("");
          }
        }}
        placeholder="Type + Enter to add"
        aria-label="Add keyword"
      />
      {keywords.length > 0 && (
        <Button variant="ghost" size="icon" onClick={() => onRemove(keywords[keywords.length - 1])} aria-label="Remove last keyword">
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
