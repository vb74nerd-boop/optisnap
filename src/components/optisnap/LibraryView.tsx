"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BadgeCheck,
  Download,
  FileSpreadsheet,
  Pin,
  PinOff,
  ScanSearch,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";

import { deletePhoto, savePhoto } from "@/lib/optisnap/db";
import { downloadBlob, embedAndBuildExport } from "@/lib/optisnap/embed";
import { buildManifestCsv, manifestFilename } from "@/lib/optisnap/csv";
import { computeScore } from "@/lib/optisnap/score";
import { contactFromProfile } from "@/lib/optisnap/store";
import type { CreatorProfile, SavedPhoto } from "@/lib/optisnap/types";
import { VerifyBadge } from "./bits";

export function LibraryView({
  photos,
  profile,
  onDelete,
  onUpdate,
  onInspect,
}: {
  photos: SavedPhoto[];
  profile: CreatorProfile;
  onDelete: (id: string) => void;
  onUpdate: (photo: SavedPhoto) => void;
  onInspect?: (id: string) => void;
}) {
  const contact = useMemo(() => contactFromProfile(profile), [profile]);

  const thumbs = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of photos) map[p.id] = URL.createObjectURL(p.blob);
    return map;
  }, [photos]);
  useEffect(() => {
    const urls = thumbs;
    return () => Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
  }, [thumbs]);

  async function reExport(p: SavedPhoto) {
    const image = {
      bytes: new Uint8Array(await p.blob.arrayBuffer()),
      mimeType: p.mimeType === "image/png" ? ("image/png" as const) : ("image/jpeg" as const),
      converted: false,
      width: p.width || 0,
      height: p.height || 0,
      blob: p.blob,
    };
    const result = await embedAndBuildExport(image, p.meta, p.filename);
    downloadBlob(result.blob, result.filename);
    const updated = { ...p, verification: result.verification };
    await savePhoto(updated);
    onUpdate(updated);
    toast.success(`Re-exported ${result.filename} with metadata embedded`);
  }

  async function toggleKeep(p: SavedPhoto) {
    const updated = { ...p, keep: !p.keep };
    await savePhoto(updated);
    onUpdate(updated);
    toast.success(updated.keep ? "Pinned — excluded from auto-cleanup" : "Unpinned");
  }

  async function deleteConfirmed(p: SavedPhoto) {
    await deletePhoto(p.id);
    onDelete(p.id);
    toast.success(`${p.filename || "Photo"} deleted from library`);
  }

  function exportCsv() {
    if (!photos.length) {
      toast.error("Library is empty — nothing to export");
      return;
    }
    const csv = buildManifestCsv(photos);
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), manifestFilename());
    toast.success(`Manifest downloaded (${photos.length} rows)`);
  }

  if (!photos.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-16 text-center">
        <BadgeCheck className="h-10 w-10 text-primary" aria-hidden />
        <p className="font-medium">Library is empty</p>
        <p className="text-sm text-muted-foreground">Save optimized photos from the Studio or Batch view and they will appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {photos.length} saved photo{photos.length === 1 ? "" : "s"} · stored locally in your browser
        </p>
        <Button variant="outline" onClick={exportCsv} data-testid="library-csv">
          <FileSpreadsheet className="mr-2 h-4 w-4" /> Export CSV manifest
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="library-grid">
        {photos.map((p) => {
          const score = computeScore(p.meta).score;
          return (
            <Card key={p.id} className="overflow-hidden" data-testid="library-card">
              <div className="relative aspect-video w-full overflow-hidden bg-muted">
                {thumbs[p.id] && (
                  <img src={thumbs[p.id]} alt={p.meta.altText || p.meta.title} className="h-full w-full object-cover" />
                )}
                <Badge className="absolute left-2 top-2" variant="secondary">
                  reach {score}
                </Badge>
                {p.keep && (
                  <Badge className="absolute right-2 top-2">
                    <Pin className="mr-1 h-3 w-3" /> kept
                  </Badge>
                )}
              </div>
              <CardContent className="space-y-3 p-4">
                <div>
                  <p className="truncate font-medium" title={p.meta.title}>
                    {p.meta.title || p.filename}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.filename} · saved {new Date(p.createdAt).toISOString().slice(0, 10)}
                  </p>
                </div>
                {p.verification && <VerifyBadge v={p.verification} />}
                <div className="flex flex-wrap gap-2">
                  {onInspect && (
                    <Button size="sm" variant="secondary" onClick={() => onInspect(p.id)} data-testid="inspect-btn">
                      <ScanSearch className="mr-1.5 h-3.5 w-3.5" /> Ispeziona
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => void reExport(p)}>
                    <Download className="mr-1.5 h-3.5 w-3.5" /> Re-export
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void toggleKeep(p)}>
                    {p.keep ? <PinOff className="mr-1.5 h-3.5 w-3.5" /> : <Pin className="mr-1.5 h-3.5 w-3.5" />}
                    {p.keep ? "Unpin" : "Keep"}
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" variant="destructive" data-testid="delete-btn">
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete this photo from the library?</AlertDialogTitle>
                        <AlertDialogDescription>
                          {p.filename} and its embedded metadata copy will be removed from your browser storage. This
                          cannot be undone. The original file on your device is not touched.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel data-testid="delete-cancel">Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          data-testid="delete-confirm"
                          onClick={() => void deleteConfirmed(p)}
                          className="bg-destructive text-white hover:bg-destructive/90"
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
