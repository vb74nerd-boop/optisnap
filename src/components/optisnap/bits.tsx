"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { VerificationResult } from "@/lib/optisnap/types";

export function ScoreRing({ score, size = 88 }: { score: number; size?: number }) {
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  const filled = (Math.max(0, Math.min(100, score)) / 100) * c;
  const color = score >= 85 ? "oklch(0.75 0.13 195)" : score >= 60 ? "oklch(0.8 0.14 85)" : "oklch(0.7 0.19 25)";
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={8} className="stroke-secondary" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={8}
          stroke={color}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${c - filled}`}
          className="transition-all duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold leading-none">{Math.round(score)}</span>
        <span className="text-[10px] text-muted-foreground">reach</span>
      </div>
    </div>
  );
}

export function CopyBtn({ text, label, className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={copy} className={className} aria-label={label || "Copy"}>
      {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
      <span className="ml-1.5">{copied ? "Copied" : label || "Copy"}</span>
    </Button>
  );
}

export function VerifyBadge({ v }: { v: VerificationResult }) {
  if (!v.found) {
    return (
      <div className="inline-flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1 text-xs text-destructive">
        <span aria-hidden>X</span> No embedded metadata found
      </div>
    );
  }
  const all = v.passed === v.total;
  return (
    <div
      className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs ${
        all
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-amber-500/40 bg-amber-500/10 text-amber-400"
      }`}
    >
      <Check className="h-3.5 w-3.5" aria-hidden />
      {all
        ? `Metadata embedded — ${v.passed}/${v.total} fields verified`
        : `Partial embed — missing: ${v.missing.join(", ")}`}
    </div>
  );
}

export function CharCount({ len, min, max, hideMin }: { len: number; min?: number; max?: number; hideMin?: boolean }) {
  const over = max !== undefined && len > max;
  const under = min !== undefined && len < min;
  return (
    <span
      className={`text-[11px] tabular-nums ${
        over ? "text-destructive" : under && !hideMin ? "text-amber-400" : "text-muted-foreground"
      }`}
    >
      {len}
      {max !== undefined ? `/${max}` : ""}
      {min !== undefined && !hideMin ? ` (min ${min})` : ""}
    </span>
  );
}
