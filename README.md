# OptiSnap — Photo & Video Metadata Manager

Make every photo findable. OptiSnap generates search-ready metadata for your photos (title, alt text, caption, file slug, category, keywords), writes platform-perfect captions for six channels, and exports the **image itself with all metadata embedded inside the file (XMP)** — so search engines, stock sites and social platforms can read it wherever the photo travels.

The same pipeline now works for **videos**: MP4, MOV and M4V files get search metadata inserted directly inside the file — no re-encode, no quality loss.

## Features

- **AI metadata generation** — upload a photo or video and get a full metadata set instantly (with a deterministic offline fallback, so the app always works)
- **Live reachability score (0-100)** — recomputes on every edit, with per-item hints
- **Six platform caption cards** — Instagram, TikTok, Facebook, LinkedIn, Pinterest and YouTube Shorts, each with its own rule set, live character/hashtag counters and one-click copy
- **Embedded-metadata export (photos)** — `Apply & export` always exports the image itself with XMP embedded (JPEG APP1 / PNG iTXt). Formats the browser cannot embed (e.g. WebP) are converted to JPG first; a `.xmp` sidecar is only a fallback
- **Embedded-metadata export (videos)** — MP4 / MOV / M4V export with metadata written into the `moov/udta` box: iTunes-style atoms every player can read (`©nam` title, `©ART` artist, `desc` description, `©cmt` comment with hashtags, `©day` date, `©gen` category, `©too` encoder) plus the full Adobe XMP packet under the `mdta` handler (dc:title, dc:creator, IPTC contact, social captions, code snippets). Verified with ffprobe — tags show up as `title`, `artist`, `comment`, `description`, `date`, `genre`, `encoder`. The video stream (`mdat`) is preserved byte-for-byte
- **In-app export QA badge** — after every export the file is read back and the embedded fields are verified (13 checks)
- **Schema.org JSON-LD + Open Graph snippets** — copy-ready code tabs
- **Persistent creator profile** — name/brand, website, email, phone, location, copyright and custom links are injected into every export automatically
- **Batch workflow** — queue many photos and videos, Analyze all, then Export all as a ZIP (embedded media + `optisnap-manifest-YYYY-MM-DD.csv` with a media-type column) or Save all to the library
- **Private library** — photos and videos are stored locally in your browser (IndexedDB), with keep/pin flag, confirm-dialog delete and auto-cleanup (7 / 30 / 90 days or never)

Everything stays on your device — photos and metadata never leave your browser; the only server call is the optional metadata-generation endpoint.

## Deploy to Vercel

**One click:** open [vercel.com/new/clone?repository-url=https://github.com/vb74nerd-boop/optisnap](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fvb74nerd-boop%2Foptisnap&project-name=optisnap), sign in with GitHub, and press **Deploy**.

**Or with the CLI:**

```bash
npm install
npm i -g vercel
vercel deploy --prod
```

No environment variables are required — the app works with the built-in heuristic metadata generator out of the box.

## Local development

```bash
npm install
npm run dev        # http://localhost:3000
npm run lint
```

## Tech stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn/ui · IndexedDB (client storage) · fflate (ZIP) — metadata embedding is implemented from scratch: `src/lib/optisnap/embed.ts` (JPEG APP1 XMP segment writer/reader and PNG iTXt XMP chunk writer/reader with CRC32) and `src/lib/optisnap/video.ts` (MP4/MOV box writer: iTunes `ilst` atoms + Adobe XMP under the `mdta` handler, with full parse/read-back).
