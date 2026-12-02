"use client";

/**
 * Modulo 3 — schermata "Ispeziona file".
 * Apre un'immagine o un video già salvato (dalla galleria o dal selettore) e
 * legge i metadati incorporati: schede raggruppate (Contatti e brand,
 * Descrizione e parole chiave, Posizione, Copyright e firma, Dati tecnici in
 * sola lettura). Ogni campo è modificabile: "Salva" riscrive i metadati nel
 * file, sempre dopo aver scaricato una copia di sicurezza dell'originale.
 * Un'icona segnala i campi che la galleria del telefono non mostra (IPTC/XMP).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { EyeOff, FileSearch, Film, Info, Save, ShieldCheck, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { inspectBytes, metaFromInspected } from "@/lib/optisnap/inspect";
import type { InspectedFields } from "@/lib/optisnap/inspect";
import { embedAndBuildExport, downloadBlob, readXmpFromBytes, verifyXmp } from "@/lib/optisnap/embed";
import { readXmpFromMp4, VIDEO_ACCEPT, VIDEO_TYPES, extForVideoMime } from "@/lib/optisnap/video";
import { verifyIntegrity, originalMetaOf } from "@/lib/optisnap/registry";
import { getRecord } from "@/lib/optisnap/db";
import type { IntegrityReport } from "@/lib/optisnap/registry-types";
import type { PhotoMeta } from "@/lib/optisnap/types";

/**
 * Props opzionali: quando il shell passa initialPhotoId (foto scelta nella
 * Library), la vista la apre subito; onConsumePreset segnala al shell che
 * il preset è stato consumato. Chiamate senza props mantengono il
 * comportamento autonomo originale (selettore file + chip della galleria).
 */
export function InspectorView({
  initialPhotoId,
  onConsumePreset,
}: {
  initialPhotoId?: string | null;
  onConsumePreset?: () => void;
} = {}) {
  const [source, setSource] = useState<{ bytes: Uint8Array; mime: string; name: string; blob: Blob } | null>(null);
  const [fields, setFields] = useState<InspectedFields | null>(null);
  const [meta, setMeta] = useState<PhotoMeta | null>(null);
  const [integrity, setIntegrity] = useState<IntegrityReport | null>(null);
  const [saving, setSaving] = useState(false);
  const [library, setLibrary] = useState<{ id: string; filename: string; kind: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshLibrary = useCallback(async () => {
    try {
      const { listPhotos } = await import("@/lib/optisnap/db");
      const all = await listPhotos();
      setLibrary(all.slice(0, 24).map((p) => ({ id: p.id, filename: p.meta.title || p.filename, kind: p.kind || "photo" })));
    } catch {
      setLibrary([]);
    }
  }, []);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  const loadBytes = useCallback(async (bytes: Uint8Array, mime: string, name: string, blob: Blob) => {
    const insp = inspectBytes(bytes);
    if (!insp) {
      toast.error("Formato non riconosciuto: ispezione disponibile per JPG, PNG, MP4, MOV e M4V");
      return;
    }
    setSource({ bytes, mime, name, blob });
    setFields(insp);
    setMeta(metaFromInspected(insp));
    const report = await verifyIntegrity(bytes, insp.recordId || null);
    setIntegrity(report);
  }, []);

  const onPickFile = useCallback(
    async (file: File) => {
      const buf = new Uint8Array(await file.arrayBuffer());
      await loadBytes(buf, file.type, file.name, file);
    },
    [loadBytes]
  );

  const openLibraryItem = useCallback(
    async (id: string) => {
      const { getPhoto } = await import("@/lib/optisnap/db");
      const photo = await getPhoto(id);
      if (!photo) return;
      const bytes = new Uint8Array(await photo.blob.arrayBuffer());
      await loadBytes(bytes, photo.mimeType, photo.filename, photo.blob);
    },
    [loadBytes]
  );

  // Preset dalla Library: apre subito il file indicato e consuma il preset.
  const consumePresetRef = useRef(onConsumePreset);
  consumePresetRef.current = onConsumePreset;
  useEffect(() => {
    if (initialPhotoId) {
      void openLibraryItem(initialPhotoId);
      consumePresetRef.current?.();
    }
  }, [initialPhotoId, openLibraryItem]);

  const set = useCallback(
    (patch: Partial<InspectedFields>) => {
      setFields((f) => (f ? { ...f, ...patch } : f));
    },
    []
  );

  const nothingFound = useMemo(() => {
    if (!fields) return false;
    const t = fields.technical;
    return !t.hasXmp && !t.hasIptcContact && !t.hasExif && t.tagsFound.length === 0 && !t.cameraInfo;
  }, [fields]);

  const statusBadge = useMemo(() => {
    if (!integrity) return null;
    if (integrity.status === "originale")
      return <Badge className="bg-primary/15 text-primary" data-testid="integrity-original">Filigrana/firma: valida · file originale</Badge>;
    if (integrity.status === "modificato")
      return <Badge variant="destructive" data-testid="integrity-modified">Firma/filigrana: alterata — il file differisce dal registro</Badge>;
    return <Badge variant="secondary" data-testid="integrity-unknown">Firma/filigrana: assente — file non presente nel registro</Badge>;
  }, [integrity]);

  /** Salva: prima la copia di sicurezza, poi riscrive i metadati nel file. */
  const saveEdits = useCallback(async () => {
    if (!source || !fields || saving) return;
    setSaving(true);
    try {
      // 1. copia di sicurezza dell'originale (sempre, prima di sovrascrivere)
      const ext = source.mime.includes("png") ? "png" : source.mime.includes("mp4") || source.mime.includes("quicktime") ? extForVideoMime(source.mime) : "jpg";
      downloadBlob(source.blob, `${source.name.replace(/\.[^.]+$/, "")}.backup.${ext}`);

      // 2. ricostruisce il meta dai campi modificati e riscrive il file
      const editedMeta = metaFromInspected(fields, meta || undefined);
      const video = source.mime.startsWith("video/") || VIDEO_TYPES.has(source.mime);
      const media = video
        ? {
            kind: "video" as const,
            bytes: source.bytes,
            mimeType: source.mime as "video/mp4" | "video/quicktime" | "video/x-m4v",
            blob: source.blob,
            converted: false as const,
          }
        : {
            bytes: source.bytes,
            mimeType: source.mime.includes("png") ? ("image/png" as const) : ("image/jpeg" as const),
            blob: source.blob,
            converted: false as const,
            width: 0,
            height: 0,
          };
      const result = await embedAndBuildExport(media, editedMeta, source.name.replace(/\.[a-z0-9]+$/i, ""));
      downloadBlob(result.blob, result.filename);

      // 3. rilettura immediata per confermare la scrittura
      const newBytes = new Uint8Array(await result.blob.arrayBuffer());
      const v = verifyXmp(video ? readXmpFromMp4(newBytes) : readXmpFromBytes(newBytes));
      toast.success(
        v.passed === v.total
          ? `Metadati riscritti in ${result.filename} (${v.passed}/${v.total} campi verificati) — backup dell'originale scaricato`
          : `Metadati riscritti (${v.passed}/${v.total} campi verificati)`
      );
      await loadBytes(newBytes, result.mimeType, result.filename, result.blob);
      await refreshLibrary();
    } catch (e) {
      toast.error(`Riscrittura non riuscita: ${e instanceof Error ? e.message : "errore"}`);
    } finally {
      setSaving(false);
    }
  }, [source, fields, meta, saving, loadBytes, refreshLibrary]);

  /** Ripristino dei metadati originali dal registro su un file alterato. */
  const restoreOriginal = useCallback(async () => {
    if (!integrity?.recordId) {
      toast.error("Questo file non è nel registro: niente da ripristinare");
      return;
    }
    const original = await originalMetaOf(integrity.recordId);
    if (!original) {
      toast.error("Record non trovato nel registro");
      return;
    }
    const record = await getRecord(integrity.recordId);
    setFields((f) =>
      f
        ? {
            ...f,
            title: original.title,
            description: original.caption || f.description,
            creator: original.creatorName,
            copyright: original.copyright,
            keywords: original.keywords,
            location: original.location,
            email: original.email,
            phone: original.phone,
            website: original.website,
          }
        : f
    );
    setMeta(original);
    void record;
    toast.success("Metadati originali caricati dal registro — clicca Salva per scriverli nel file");
  }, [integrity]);

  return (
    <div className="space-y-6">
      <div
        role="button"
        tabIndex={0}
        aria-label="Apri un file da ispezionare"
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
        }}
        className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center transition-colors hover:border-primary/50"
      >
        <FileSearch className="h-10 w-10 text-primary" aria-hidden />
        <div>
          <p className="font-medium">Ispeziona file — apri un&apos;immagine o un video (galleria o selettore)</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Lettura e scrittura di EXIF, IPTC e XMP per le immagini; tag del contenitore MP4/MOV e XMP per i video. Un
            backup dell&apos;originale viene scaricato prima di ogni riscrittura.
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept={`${VIDEO_ACCEPT}`}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onPickFile(f);
            e.target.value = "";
          }}
        />
      </div>

      {library.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Apri dalla galleria:</span>
          {library.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void openLibraryItem(item.id)}
              className="max-w-[220px] truncate rounded-full border px-2.5 py-0.5 text-xs hover:bg-muted"
              title={item.filename}
            >
              {item.kind === "video" && <Film className="mr-1 inline h-3 w-3" aria-hidden />}
              {item.filename}
            </button>
          ))}
        </div>
      )}

      {fields && source && (
        <Card data-testid="inspector-card">
          <CardContent className="p-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{fields.technical.container}</Badge>
              <Badge variant="outline" className="gap-1" title="I campi IPTC e XMP esistono nel file ma la galleria del telefono non li mostra">
                <EyeOff className="h-3 w-3" aria-hidden /> IPTC/XMP non visibili nella galleria del telefono
              </Badge>
              {nothingFound && (
                <Badge variant="destructive" data-testid="no-metadata-warning">
                  Nessun metadato incorporato rilevato — compila i campi e premi Salva per scriverli nel file
                </Badge>
              )}
              {statusBadge}
              {integrity?.status === "modificato" && (
                <Button variant="outline" size="sm" onClick={() => void restoreOriginal()} data-testid="restore-btn">
                  <ShieldCheck className="mr-2 h-4 w-4" /> Ripristina metadati originali dal registro
                </Button>
              )}
            </div>

            <Tabs defaultValue="contacts">
              <TabsList className="flex h-auto flex-wrap">
                <TabsTrigger value="contacts">Contatti e brand</TabsTrigger>
                <TabsTrigger value="desc">Descrizione e parole chiave</TabsTrigger>
                <TabsTrigger value="position">Posizione</TabsTrigger>
                <TabsTrigger value="rights">Copyright e firma</TabsTrigger>
                <TabsTrigger value="tech">Dati tecnici (sola lettura)</TabsTrigger>
              </TabsList>

              <TabsContent value="contacts" className="mt-4 space-y-3">
                <Field label="Creatore / artista" value={fields.creator} onChange={(v) => set({ creator: v })} />
                <Field label="Email (IPTC)" value={fields.email} onChange={(v) => set({ email: v })} />
                <Field label="Telefono (IPTC)" value={fields.phone} onChange={(v) => set({ phone: v })} />
                <Field label="Sito (IPTC)" value={fields.website} onChange={(v) => set({ website: v })} />
              </TabsContent>

              <TabsContent value="desc" className="mt-4 space-y-3">
                <Field label="Titolo" value={fields.title} onChange={(v) => set({ title: v })} />
                <div className="space-y-1.5">
                  <Label htmlFor="insp-desc">Descrizione</Label>
                  <Textarea
                    id="insp-desc"
                    rows={4}
                    value={fields.description}
                    onChange={(e) => set({ description: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="insp-kw">Parole chiave (separate da virgola)</Label>
                  <Textarea
                    id="insp-kw"
                    rows={2}
                    value={fields.keywords.join(", ")}
                    onChange={(e) =>
                      set({
                        keywords: e.target.value
                          .split(/[,;\n]+/)
                          .map((k) => k.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </div>
              </TabsContent>

              <TabsContent value="position" className="mt-4 space-y-3">
                <Field label="Località (photoshop:City / IPTC)" value={fields.location} onChange={(v) => set({ location: v })} />
                <Field label="URL di riferimento" value={fields.refUrl || ""} onChange={(v) => set({ refUrl: v })} />
                <Field label="Ruolo dell'immagine" value={fields.role || ""} onChange={(v) => set({ role: v })} />
              </TabsContent>

              <TabsContent value="rights" className="mt-4 space-y-3">
                <Field label="Copyright" value={fields.copyright} onChange={(v) => set({ copyright: v })} />
                {fields.recordId && (
                  <p className="text-xs text-muted-foreground">
                    Identificativo di registro: <span className="text-foreground">{fields.recordId}</span>
                    {fields.typology ? ` · tipologia ${fields.typology}` : ""}
                    {fields.channelsFound.length ? ` · ${fields.channelsFound.length} blocchi canale nell'XMP` : ""}
                  </p>
                )}
              </TabsContent>

              <TabsContent value="tech" className="mt-4 space-y-2 text-sm text-muted-foreground">
                <p>Contenitore: {fields.technical.container}</p>
                <p>XMP incorporato: {fields.technical.hasXmp ? "sì" : "no"} · Contatto IPTC: {fields.technical.hasIptcContact ? "sì" : "no"} · EXIF: {fields.technical.hasExif ? "sì" : "no"}</p>
                {fields.technical.cameraInfo && <p>Fotocamera: {fields.technical.cameraInfo}</p>}
                {fields.technical.capturedAt && <p>Data di scatto: {fields.technical.capturedAt}</p>}
                {fields.technical.gps && <p>Coordinate GPS: {fields.technical.gps}</p>}
                {fields.technical.tagsFound.length > 0 && <p>Atomi video letti: {fields.technical.tagsFound.join(", ")}</p>}
                <p className="flex items-start gap-2 text-xs">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                  I campi XMP e IPTC restano nel file anche se la galleria del telefono non li mostra: sono quelli che
                  usano i motori di ricerca, i siti stock e il CRM.
                </p>
              </TabsContent>
            </Tabs>

            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void saveEdits()} disabled={saving} data-testid="inspector-save">
                <Save className="mr-2 h-4 w-4" /> Salva (con backup)
              </Button>
              <Button variant="ghost" onClick={() => { setSource(null); setFields(null); setMeta(null); setIntegrity(null); }} data-testid="inspector-close">
                <Trash2 className="mr-2 h-4 w-4" /> Chiudi
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`insp-${label}`}>{label}</Label>
      <Input id={`insp-${label}`} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
