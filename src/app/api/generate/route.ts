import { NextRequest, NextResponse } from "next/server";
import { heuristicSuggestions } from "@/lib/optisnap/generate";
import { generatePlatformCopy } from "@/lib/optisnap/platforms";
import type { PhotoMeta } from "@/lib/optisnap/types";

export const runtime = "nodejs";

interface GenerateBody {
  filename: string;
  context?: string;
  contact?: {
    creatorName?: string;
    website?: string;
    email?: string;
    phone?: string;
    location?: string;
    copyright?: string;
  };
}

function buildMeta(s: ReturnType<typeof heuristicSuggestions>, contact: GenerateBody["contact"], aiMode: "ai" | "heuristic"): PhotoMeta {
  const meta: PhotoMeta = {
    title: s.title,
    altText: s.altText,
    caption: s.caption,
    slug: s.slug,
    category: s.category,
    keywords: s.keywords,
    creatorName: contact?.creatorName || "",
    website: contact?.website || "",
    email: contact?.email || "",
    phone: contact?.phone || "",
    location: contact?.location || "",
    copyright: contact?.copyright || "",
    platformCopy: {} as PhotoMeta["platformCopy"],
    aiMode,
    generatedAt: new Date().toISOString(),
  };
  meta.platformCopy = generatePlatformCopy(meta);
  return meta;
}

export async function POST(req: NextRequest) {
  let body: GenerateBody;
  try {
    body = (await req.json()) as GenerateBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const filename = (body.filename || "photo.jpg").slice(0, 200);
  const base = buildMeta(heuristicSuggestions(filename), body.contact, "heuristic");

  // Try the AI path; on any failure (no credentials, unsupported runtime, rate
  // limits) the deterministic heuristic metadata is returned instead, so the
  // app stays fully functional in every deployment environment.
  try {
    const mod = await import("z-ai-web-dev-sdk");
    const zai = await (mod.default ?? mod).create();
    const prompt = [
      "You are an SEO metadata specialist for photographers. Given an image filename, produce JSON with exactly these keys:",
      '{"title": string (40-70 chars, descriptive, search-friendly),',
      ' "altText": string (20-125 chars, literal visual description),',
      ' "caption": string (120-400 chars, 3 sentences, engaging but factual),',
      ' "category": one of Photography|Portrait|Nature|Landscape|Urban|Architecture|Food|Product|Travel|Abstract|Event|Art,',
      ' "keywords": array of 8-12 lowercase keywords}',
      `Filename: ${filename}`,
      body.context ? `Extra context from the user: ${body.context.slice(0, 300)}` : "",
      "Respond with JSON only, no markdown fences.",
    ]
      .filter(Boolean)
      .join("\n");
    const completion = await zai.chat.completions.create({
      messages: [
        { role: "system", content: "You output only valid JSON." },
        { role: "user", content: prompt },
      ],
    });
    const raw = completion.choices?.[0]?.message?.content || "";
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]) as Partial<{
        title: string;
        altText: string;
        caption: string;
        category: string;
        keywords: string[];
      }>;
      const meta = buildMeta(heuristicSuggestions(filename), body.contact, "ai");
      if (parsed.title) meta.title = String(parsed.title).slice(0, 100);
      if (parsed.altText) meta.altText = String(parsed.altText).slice(0, 200);
      if (parsed.caption) meta.caption = String(parsed.caption).slice(0, 600);
      if (parsed.category) meta.category = parsed.category;
      if (Array.isArray(parsed.keywords) && parsed.keywords.length) {
        meta.keywords = parsed.keywords.map((k) => String(k).toLowerCase()).slice(0, 15);
      }
      meta.platformCopy = generatePlatformCopy(meta);
      return NextResponse.json({ mode: "ai", meta });
    }
  } catch {
    // fall through to heuristic result
  }
  return NextResponse.json({ mode: "heuristic", meta: base });
}
