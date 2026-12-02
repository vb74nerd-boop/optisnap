"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Info, Save, Trash2, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import type { AppSettings, CleanupDays, CreatorProfile } from "@/lib/optisnap/types";

export function ProfileView({
  profile,
  settings,
  onProfileChange,
  onSettingsChange,
}: {
  profile: CreatorProfile;
  settings: AppSettings;
  onProfileChange: (p: CreatorProfile) => void;
  onSettingsChange: (s: AppSettings) => void;
}) {
  const [draft, setDraft] = useState<CreatorProfile>(profile);
  const [daysDraft, setDaysDraft] = useState<CleanupDays>(settings.keepDays);

  function set<K extends keyof CreatorProfile>(key: K, value: CreatorProfile[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function save() {
    onProfileChange(draft);
    onSettingsChange({ keepDays: daysDraft });
    toast.success("Profile and settings saved — future exports will carry this credit");
  }

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardContent className="space-y-4 p-6">
          <div>
            <h2 className="font-semibold">Creator profile</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Fill this in once — it is injected automatically into every photo&apos;s metadata and every batch export.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Name" value={draft.name} onChange={(v) => set("name", v)} id="p-name" />
            <Field label="Brand / studio" value={draft.brand} onChange={(v) => set("brand", v)} id="p-brand" />
            <Field label="Website (https://…)" value={draft.website} onChange={(v) => set("website", v)} id="p-site" type="url" />
            <Field label="Email" value={draft.email} onChange={(v) => set("email", v)} id="p-email" type="email" />
            <Field label="Phone" value={draft.phone} onChange={(v) => set("phone", v)} id="p-phone" type="tel" />
            <Field label="Location" value={draft.location} onChange={(v) => set("location", v)} id="p-loc" />
          </div>
          <Field
            label="Copyright line"
            placeholder="© 2026 Studio. All rights reserved."
            value={draft.copyright}
            onChange={(v) => set("copyright", v)}
            id="p-copy"
          />

          <div className="space-y-2">
            <Label>Custom links</Label>
            {draft.links.map((l, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  value={l.label}
                  placeholder="Label (e.g. Portfolio)"
                  aria-label={`Link ${i + 1} label`}
                  onChange={(e) => {
                    const links = [...draft.links];
                    links[i] = { ...links[i], label: e.target.value };
                    set("links", links);
                  }}
                />
                <Input
                  value={l.url}
                  placeholder="https://…"
                  aria-label={`Link ${i + 1} URL`}
                  onChange={(e) => {
                    const links = [...draft.links];
                    links[i] = { ...links[i], url: e.target.value };
                    set("links", links);
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove link ${i + 1}`}
                  onClick={() => set("links", draft.links.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              onClick={() => set("links", [...draft.links, { label: "", url: "" }])}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Add link
            </Button>
          </div>

          <Button onClick={save} data-testid="profile-save">
            <Save className="mr-2 h-4 w-4" /> Save profile &amp; settings
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardContent className="space-y-4 p-6">
            <div>
              <h2 className="font-semibold">Library auto-cleanup</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                On load, saved photos older than this period are removed — unless they are pinned with{" "}
                <strong>Keep</strong>. Never disables cleanup entirely.
              </p>
            </div>
            <RadioGroup
              value={String(daysDraft)}
              onValueChange={(v) => setDaysDraft(Number(v) as CleanupDays)}
              className="gap-3"
              data-testid="cleanup-radios"
            >
              {[
                { v: 7, label: "7 days" },
                { v: 30, label: "30 days (recommended)" },
                { v: 90, label: "90 days" },
                { v: 0, label: "Never delete" },
              ].map((o) => (
                <div key={o.v} className="flex items-center space-x-3">
                  <RadioGroupItem value={String(o.v)} id={`days-${o.v}`} />
                  <Label htmlFor={`days-${o.v}`} className="font-normal cursor-pointer">
                    {o.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex gap-3 p-6 text-sm text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
            <p>
              Everything stays on this device: photos and metadata live in your browser storage, the creator profile in
              local settings. Exports embed XMP metadata inside the image file, so your photos stay searchable and
              credited wherever they are uploaded.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  id,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  id: string;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
