"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { CopyBtn } from "./bits";
import { buildSchemaLd, buildOgSnippet } from "@/lib/optisnap/xmp";
import type { PhotoMeta } from "@/lib/optisnap/types";

export function CodeTabs({ meta }: { meta: PhotoMeta }) {
  const schema = buildSchemaLd(meta);
  const og = buildOgSnippet(meta);
  return (
    <Tabs defaultValue="schema" className="w-full">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="schema">Schema.org JSON-LD</TabsTrigger>
        <TabsTrigger value="og">Open Graph tags</TabsTrigger>
      </TabsList>
      <TabsContent value="schema" className="space-y-2">
        <p className="text-xs text-muted-foreground">
          Paste inside <code className="text-primary">&lt;script type=&quot;application/ld+json&quot;&gt;</code> on the page that shows this photo.
        </p>
        <pre className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed">{schema}</pre>
        <CopyBtn text={schema} label="Copy JSON-LD" />
      </TabsContent>
      <TabsContent value="og" className="space-y-2">
        <p className="text-xs text-muted-foreground">
          Paste inside the <code className="text-primary">&lt;head&gt;</code> of the photo page so link previews and crawlers see it.
        </p>
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-xs leading-relaxed">{og}</pre>
        <CopyBtn text={og} label="Copy OG tags" />
      </TabsContent>
    </Tabs>
  );
}

export function CodeSnippetChip({ meta }: { meta: PhotoMeta }) {
  const hasSchema = !!meta.title;
  return (
    <Button asChild variant="ghost" size="sm" disabled={!hasSchema}>
      <span>{hasSchema ? "Schema + OG ready" : "No metadata yet"}</span>
    </Button>
  );
}

export { Input };
