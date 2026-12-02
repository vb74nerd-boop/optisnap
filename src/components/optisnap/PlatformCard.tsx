"use client";

import { PLATFORM_MAP, copyToClipboardText } from "@/lib/optisnap/platforms";
import type { PhotoMeta, PlatformKey, PlatformCopy } from "@/lib/optisnap/types";
import { CharCount, CopyBtn } from "./bits";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

interface Props {
  platformKey: PlatformKey;
  meta: PhotoMeta;
  onChange: (copy: PlatformCopy) => void;
}

function parseTags(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#/, "").trim().toLowerCase())
    .filter(Boolean);
}

export function PlatformCard({ platformKey, meta, onChange }: Props) {
  const cfg = PLATFORM_MAP[platformKey];
  const copy = meta.platformCopy[platformKey];
  if (!copy) return null;

  const captionLen = copy.caption.length;
  const tags = copy.tags;
  const tagCount = tags.length;
  const captionOver = captionLen > cfg.captionMax;
  const captionUnder = captionLen < cfg.captionMin;
  const tagsBad = tagCount < cfg.tagsMin || tagCount > cfg.tagsMax;

  const combined = copyToClipboardText(copy, platformKey);
  const tagsText = tags.map((t) => `#${t.replace(/^#/, "")}`).join(" ");

  const isPin = platformKey === "pinterest";
  const isYt = platformKey === "youtube";

  return (
    <div className="space-y-4" data-testid={`platform-${platformKey}`}>
      <div className="rounded-md border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
        <p className="mb-1 font-medium text-foreground">Platform rules</p>
        <ul className="list-disc space-y-0.5 pl-4">
          {cfg.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>

      {(isPin || isYt) && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor={`${platformKey}-title`}>{isPin ? "Pin title" : "Video title"}</Label>
            <CharCount len={(copy.title || "").length} max={100} hideMin />
          </div>
          <Input
            id={`${platformKey}-title`}
            value={copy.title || ""}
            onChange={(e) => onChange({ ...copy, title: e.target.value })}
          />
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor={`${platformKey}-caption`}>
            {isPin ? "Pin description" : isYt ? "Description" : "Caption"}
          </Label>
          <CharCount len={captionLen} min={cfg.captionMin} max={cfg.captionMax} />
        </div>
        <Textarea
          id={`${platformKey}-caption`}
          rows={isYt || platformKey === "linkedin" ? 8 : 5}
          value={copy.caption}
          onChange={(e) => onChange({ ...copy, caption: e.target.value })}
          className={captionOver ? "border-destructive" : captionUnder ? "border-amber-500/60" : ""}
        />
      </div>

      {isPin && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="pinterest-alt">Pinterest alt text</Label>
            <CharCount len={(copy.altText || "").length} max={500} hideMin />
          </div>
          <Textarea
            id="pinterest-alt"
            rows={3}
            value={copy.altText || ""}
            onChange={(e) => onChange({ ...copy, altText: e.target.value })}
          />
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor={`${platformKey}-tags`}>
            {isYt ? "Tags list" : "Hashtags"}{" "}
            <Badge variant={tagsBad ? "destructive" : "secondary"} className="ml-1">
              {tagCount}
              {isYt ? ` · ${copy.tags.join(", ").length}/500 budget` : ` of ${cfg.tagsMin}-${cfg.tagsMax}`}
            </Badge>
          </Label>
        </div>
        <Input
          id={`${platformKey}-tags`}
          value={tags.map((t) => `#${t.replace(/^#/, "")}`).join(" ")}
          onChange={(e) => onChange({ ...copy, tags: parseTags(e.target.value) })}
        />
      </div>

      {isPin && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pinterest-board">Board suggestion</Label>
            <Input
              id="pinterest-board"
              value={copy.boardSuggestion || ""}
              onChange={(e) => onChange({ ...copy, boardSuggestion: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pinterest-link">Destination link</Label>
            <Input
              id="pinterest-link"
              placeholder="Add your website in Profile"
              value={copy.destinationLink || ""}
              onChange={(e) => onChange({ ...copy, destinationLink: e.target.value })}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <CopyBtn text={combined} label={isYt ? "Copy title + description + tags" : "Copy caption + hashtags"} />
        <CopyBtn text={tagsText} label="Copy hashtags" />
        <CopyBtn text={copy.caption} label="Copy caption" />
        {isYt && copy.tagsList !== undefined && (
          <CopyBtn text={copy.tagsList} label="Copy tags list" />
        )}
      </div>
    </div>
  );
}
