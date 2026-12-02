# OptiSnap

Photo metadata optimization studio. Generate titles, descriptions and keywords, publish
platform-optimized captions, and export photos with EXIF / XMP / PNG metadata **embedded**,
then verify retention with a built-in audit.

Built with Next.js 14 (App Router), React 18, Tailwind CSS 3 and TypeScript. No backend and no
database: your photos and profile live entirely in your browser (IndexedDB + localStorage),
which makes the app fully private and trivially deployable.

## Features

- **Metadata generation** - a deterministic generator composes a title, description and 8-15
  keywords from the filename, an optional context brief and the image dimensions. Everything
  stays editable.
- **Platform-differentiated publishing** - a rule engine produces copy per platform with live
  validation warnings:
  - Instagram: hook up to 125 characters up front, 8-12 hashtags
  - TikTok: 80-150 character caption, 3-5 hashtags
  - Facebook: 0-2 hashtags, ends with a question
  - LinkedIn: bullet points, link goes in the first comment (note shown)
  - Pinterest: keyword-rich title up to 100 chars, 200-400 char pin description with a Save
    call-to-action, 3-8 hashtags
  - YouTube Shorts: title up to 100 chars including #Shorts, front-loaded hook, 3-5 hashtags
    including #Shorts
- **Metadata embedding on export** - the export is always the image itself with metadata
  written into it:
  - JPG: EXIF (Artist, Copyright, ImageDescription, Software, XPTitle, XPKeywords) via
    piexifjs plus an XMP APP1 segment (dc:title, dc:description, dc:subject, dc:creator,
    dc:rights, Iptc4xmpCore contact, photoshop:City)
  - PNG: iTXt text chunks (Title, Description, Keywords, Author, Copyright, Location,
    Creation Time) plus the standard XML:com.adobe.xmp iTXt chunk
  - WebP / GIF / other browser-decodable formats are converted to JPG first so nothing is lost;
    an `.xmp` sidecar is produced only when a format cannot be embedded in the browser
- **EXIF/IPTC completeness audit** - after every export the written bytes are parsed back
  (EXIF APP1, XMP APP1, PNG chunks) and compared with what should have been written. You get a
  0-100% retention score and a pass/fail check list. The photo detail page also includes an
  inspector showing the metadata embedded in the original file.
- **Batch workflow** - process many photos at once and export a single ZIP containing the
  embedded images, `.xmp` fallbacks where needed, and `manifest.csv`.
- **CSV manifest for CMS sync** - filename, title, description, keywords, creator, copyright,
  location, dimensions, timestamps, audit score and every per-platform caption (Instagram,
  TikTok, Facebook, LinkedIn + first-comment note, Pinterest title/description, YouTube title +
  description). UTF-8 BOM included for Excel.
- **Private library** - every processed photo is stored locally. Reopen any photo in the
  Studio, re-export it, copy all captions, inspect or delete it. Deletion always asks for
  confirmation (Cancel keeps the photo; confirming updates the count immediately and nothing
  reappears after refresh).
- **Scheduled gallery cleanup** - optional auto-delete of photos older than N days
  (7/14/30/60/90 or a custom value). Runs when the Studio or Library loads, and on demand from
  Settings. Off by default.
- **Creator profile** - name/brand, website, email, phone, location, copyright notice and
  custom links, injected into every export.

## Deploy to Vercel

1. Push or import this repository.
2. In Vercel: **Add New Project > Import** the repository.
3. Vercel detects Next.js automatically. No environment variables are needed.
4. Deploy.

Or with the CLI:

```bash
npm install
npx vercel --prod
```

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Project structure

```
app/            Studio (/), Library (/library, /library/[id]), Profile, Settings
components/     DropZone, MetadataPanel, PlatformPanel, AuditPanel, ConfirmDialog, Header
lib/
  generator.ts  metadata generation from filename + brief + dimensions
  platforms.ts  per-platform rule engine + validation warnings
  xmp.ts        XMP packet builder and parser (dc, photoshop, Iptc4xmpCore)
  embed.ts      JPEG EXIF + XMP APP1, PNG iTXt chunks, format conversion
  reader.ts     reads back embedded metadata from exported files
  audit.ts      completeness audit and retention score
  csv.ts        CSV manifest builder
  exporters.ts  export pipeline shared by Studio and Library
  storage.ts    IndexedDB library + localStorage profile/settings + cleanup
```

## Privacy

Photos never leave the device. There is no server component, no analytics and no external API
calls. Everything works offline after the first load.
