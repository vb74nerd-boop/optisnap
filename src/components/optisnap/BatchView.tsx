"use client";

import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { v4 as uuid } from "uuid";
import { CheckCircle2, FileSpreadsheet, Layers, Loader2, PlayCircle, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

import { heuristicSuggestions, buildFullMeta } from "@/lib/optisnap/generate";
import { embedAndBuildExport, makeEmbeddable, downloadBlob, type EmbeddableImage } from "@/lib/optisnap/embed";
import { buildManifestCsv, manifestFilename } from "@/lib/optisnap/csv";
import { computeScore } from "@/lib/optisnap/score";
import { contactFromProfile } from "@/lib/optisnap/store";
import type { CreatorProfile, PhotoMeta, SavedPhoto } from "@/lib/optisnap/types";
import { VerifyBadge } from "./bits";

interface BatchRow {
  id: string;
  file: File;
  image?: EmbeddableImage;
  meta?: PhotoMeta;
  status: "queued" | "analyzing" | "ready" | "exporting" | "exported" | "error";
  verification?: SavedPhoto["verification"];
  exportedName?: string;
  saved?: boolean;
}

export function BatchView({
  profile,
  onSavedToLibrary,
}: {
  profile: CreatorProfile;
  onSavedToLibrary: (photo: SavedPhoto) => void;
}) {
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const contact = useMemo(() => contactFromProfile(profile), [profile]);

  const updateRow = useCallback((id: string, patch: Partial<BatchRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }, []);

  const addFiles = useCallback(
    (files: File[]) => {
      const accepted = files.filter((f) => f.type.startsWith("image/"));
      if (!accepted.length) {
        toast.error("Only image files can be optimized");
        return;
      }
      setRows((prev) => [
        ...prev,
        ...accepted.map<BatchRow>((f) => ({
          id: uuid(),
          file: f,
          status: "queued",
        })),
      ]);
      toast.success(`${accepted.length} file(s) queued`);
    },
    []
  );

  async function analyzeAll() {
    setBusy(true);
    try {
      for (const row of rows) {
        if (row.status === "exported") continue;
        updateRow(row.id, { status: "analyzing" });
        try {
          if (!row.image) {
            const image = await makeEmbeddable(row.file);
            updateRow(row.id, { image });
          }
          let meta: PhotoMeta;
          try {
            const res = await fetch("/api/generate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ filename: row.file.name, contact }),
            });
            if (!res.ok) throw new Error(String(res.status));
            const data = (await res.json()) as { meta: PhotoMeta };
            meta = data.meta;
          } catch {
            meta = buildFullMeta(heuristicSuggestions(row.file.name), contact);
          }
          updateRow(row.id, { meta, status: "ready" });
        } catch {
          updateRow(row.id, { status: "error" });
        }
      }
      toast.success("Analyze all finished");
    } finally {
      setBusy(false);
    }
  }

  async function exportAll() {
    const pending = rows.filter((r) => r.status === "ready" && r.meta && r.image);
    if (!pending.length) {
      toast.error("Analyze the queue first, then export");
      return;
    }
    setBusy(true);
    try {
      const zipFiles: Record<string, Uint8Array> = {};
      const manifestRows: SavedPhoto[] = [];
      let ok = 0;
      for (const row of pending) {
        updateRow(row.id, { status: "exporting" });
        try {
          const result = await embedAndBuildExport(row.image!, row.meta!, row.file.name.replace(/\.[a-z0-9]+$/i, ""));
          zipFiles[result.filename] = new Uint8Array(await result.blob.arrayBuffer());
          updateRow(row.id, {
            status: "exported",
            verification: result.verification,
            exportedName: result.filename,
          });
          manifestRows.push({
            id: row.id,
            filename: result.filename,
            mimeType: row.image!.mimeType,
            width: row.image?.width,
            height: row.image?.height,
            createdAt: Date.now(),
            keep: false,
            meta: row.meta!,
            verification: result.verification,
            blob: row.image!.blob,
          });
          ok++;
        } catch {
          updateRow(row.id, { status: "error" });
        }
      }
      zipFiles[manifestFilename()] = new TextEncoder().encode(buildManifestCsv(manifestRows));
      const { zipSync } = await import("fflate");
      const zipped = zipSync(zipFiles);
      downloadBlob(
        new Blob([zipped as BlobPart], { type: "application/zip" }),
        `optisnap-batch-${new Date().toISOString().slice(0, 10)}.zip`
      );
      toast.success(`Exported ${ok} file(s) as ZIP with CSV manifest`);
    } finally {
      setBusy(false);
    }
  }

  async function saveAll() {
    const ready = rows.filter((r) => r.status === "ready" && r.meta && r.image);
    if (!ready.length) {
      toast.error("Analyze the queue first, then save");
      return;
    }
    setBusy(true);
    try {
      for (const row of ready) {
        const result = await embedAndBuildExport(row.image!, row.meta!, row.file.name.replace(/\.[a-z0-9]+$/i, ""));
        const saved: SavedPhoto = {
          id: uuid(),
          filename: row.file.name,
          mimeType: result.mimeType,
          width: row.image?.width,
          height: row.image?.height,
          createdAt: Date.now(),
          keep: false,
          meta: row.meta!,
          verification: result.verification,
          blob: result.blob,
        };
        onSavedToLibrary(saved);
        updateRow(row.id, { saved: true });
      }
      toast.success(`Saved ${ready.length} photo(s) to library`);
    } finally {
      setBusy(false);
    }
  }

  function exportCsvOnly() {
    const withMeta = rows.filter((r) => r.meta);
    if (!withMeta.length) {
      toast.error("Analyze the queue first");
      return;
    }
    const manifestRows: SavedPhoto[] = withMeta.map((r) => ({
      id: r.id,
      filename: r.file.name,
      mimeType: r.image?.mimeType || "image/jpeg",
      createdAt: Date.now(),
      keep: false,
      meta: r.meta!,
      blob: r.image?.blob || r.file,
    }));
    downloadBlob(
      new Blob([buildManifestCsv(manifestRows)], { type: "text/csv;charset=utf-8" }),
      manifestFilename()
    );
    toast.success(`Manifest downloaded (${manifestRows.length} rows)`);
  }

  return (
    <div className="space-y-6">
      <div
        role="button"
        tabIndex={0}
        aria-label="Queue photos for batch processing"
        onClick={() => document.getElementById("batch-file-input")?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") document.getElementById("batch-file-input")?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          addFiles(Array.from(e.dataTransfer.files));
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
          dragOver ? "border-primary bg-primary/10" : "border-border hover:border-primary/50 hover:bg-muted/30"
        }`}
      >
        <Layers className="h-10 w-10 text-primary" aria-hidden />
        <div>
          <p className="font-medium">Drop a batch of photos here</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Analyze all → Export all (ZIP + CSV manifest) or Save all to library
          </p>
        </div>
        <input
          id="batch-file-input"
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
      </div>

      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2" data-testid="batch-actions">
            <Button onClick={() => void analyzeAll()} disabled={busy} data-testid="batch-analyze">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlayCircle className="mr-2 h-4 w-4" />}
              Analyze all
            </Button>
            <Button onClick={() => void exportAll()} disabled={busy} variant="default" data-testid="batch-export">
              <CheckCircle2 className="mr-2 h-4 w-4" /> Export all (ZIP)
            </Button>
            <Button onClick={() => void saveAll()} disabled={busy} variant="outline" data-testid="batch-save">
              <Save className="mr-2 h-4 w-4" /> Save all to library
            </Button>
            <Button onClick={exportCsvOnly} disabled={busy} variant="ghost" data-testid="batch-csv">
              <FileSpreadsheet className="mr-2 h-4 w-4" /> Export CSV manifest
            </Button>
          </div>

          <Card>
            <CardContent className="p-0">
              <ul className="divide-y" data-testid="batch-rows">
                {rows.map((r) => {
                  const score = r.meta ? computeScore(r.meta).score : null;
                  return (
                    <li key={r.id} className="flex items-center gap-3 px-4 py-3" data-testid="batch-row">
                      <span className="min-w-0 flex-1 truncate text-sm">{r.file.name}</span>
                      {score !== null && <Badge variant="secondary">reach {score}</Badge>}
                      {r.status === "exported" && r.verification && <VerifyBadge v={r.verification} />}
                      {r.saved && <Badge className="bg-primary/15 text-primary">saved</Badge>}
                      <Badge
                        variant={
                          r.status === "error"
                            ? "destructive"
                            : r.status === "exported" || r.status === "ready"
                              ? "secondary"
                              : "outline"
                        }
                        data-testid="row-status"
                      >
                        {r.status}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
