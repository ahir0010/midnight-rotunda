# The Midnight Rotunda

A photoreal 3D library at night that you walk through. Scroll to follow a guided path from the great doors through a domed rotunda into two wings, Fantasy and Science Fiction. Books are old tome-sized volumes on the ground floor; the galleries above are lined with panelled cabinets, and the two other arches are sealed with doors. Hover a spine to grey it out and lift it, click to pull it from the shelf, then open it in the reader.

## Run it

Requires Node 20+.

```bash
npm install
npm run dev              # http://localhost:5173
```

The processed assets (KTX2 textures, compressed models and the baked hall) are in `public/assets`, so that is all a fresh clone needs.

## Asset pipeline (only to rebuild assets)

| Step | Command | Needs |
|---|---|---|
| Download CC0 sources (Poly Haven) into `.cache/` | `npm run assets:fetch` | |
| Encode textures to KTX2 (UASTC + zstd, mipmaps) | `bash scripts/textures-ktx2.sh` | KTX-Software 4.x |
| Pack props into meshopt GLBs | `bash scripts/pack-models.sh` | |
| Export the static hall + light rig from the running site | `node scripts/export-hall.mjs` (dev server running) | |
| Bake lighting in Cycles (GPU) | `blender -b --factory-startup --python blender/bake_hall.py -- --samples 320` | Blender 4.2+ (built with 5.3) |
| Compress the bake, encode lightmaps, refresh the preload manifest | `bash scripts/bake-finish.sh` | KTX-Software |

The bake is exported from the live scene, so a change to `src/world/layout.ts` or the architecture only needs the last three steps. `blender/README.md` explains what is baked.

## Build and deploy

```bash
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ locally
```

**Vercel:** import the repo. The framework preset is Vite, the build command is `npm run build` and the output directory is `dist`.
**Netlify:** set the build command to `npm run build` and the publish directory to `dist`. Or run `npx netlify deploy --prod --dir=dist`.

Assets in `public/assets` are large. Both hosts serve them from their CDN with no extra configuration.

## Controls

| | Desktop | Touch |
|---|---|---|
| Walk the guided path | Scroll, arrow keys, Page Down | Swipe up |
| Look around | Move the mouse, or drag | Drag |
| Free roam | **F** or the Roam button, then WASD/arrows + mouse (click to lock the pointer), Shift to hurry | |
| Take a book down | Hover a spine (it turns grey and lifts), then click | First tap = hover, second tap = take it |
| Reader | Drag a page by its outer edge (or tap the edge), ← → or the buttons to turn, Esc returns the book | Swipe left/right |
| Catalogue | Catalogue button: search, then choose a book to fly to its shelf | |

## Adding books

Each book is one Markdown file in `src/content/books/`. There are 40, all in the Fantasy wing for now. Drop a new file in and it is shelved automatically, with no code changes. The dev server rebuilds the catalogue as you save.

```markdown
---
id: my-book
title: My Book
author: A. Writer
genre: fantasy               # fantasy | sci-fi
hook: One sentence that sells it.
tags: [tag one, tag two]
pages: 160                   # the novel's length shown on the index card (optional)
cover: #4a1712
foil: #d8b35a
material: leather            # or cloth
---

## First chapter title

Paragraphs separated by blank lines. *Italics* work. A line with *** is a scene break.

## Second chapter title
```

The spine, cover and shelf slot are generated from these fields. Each wing's featured case holds up to 72 catalogued books, filling outward from eye level. Books on the shelves are tome-sized (1.5x taller, 1.9x thicker than a hardback; `TOME_H` / `TOME_T` in `src/world/shelves.ts`), about 12,400 spines in all.

**How it stays light:** `scripts/build-books.mjs` splits the files at build time. The site bundles only a small catalogue (titles, hooks and contents, about 0.7 KB per book; 29 KB for all 40). Each book's text is written to `public/books/<id>.json` with a content hash. It is fetched only when you hover or take the book down, so it is usually there before the cover opens, and cached afterwards. A thousand books would add roughly 700 KB to the first load and nothing to frame time.

**Drafting more with Claude (optional, offline):** `scripts/draft-book.mjs` writes new books in this format with Claude Opus 5.5:

```bash
ant auth login   # or set ANTHROPIC_API_KEY
node scripts/draft-book.mjs --wing sci-fi --title "The Salt Regent" --hook "One sentence."
node scripts/draft-book.mjs --batch ideas.json   # [{ "wing": ..., "title": ..., "hook": ..., "author": ... }]
```

It runs on your machine and bills your API account; the website never calls the API. Read every draft before publishing it.

## Project layout

```
src/
  content/books/*.md     the books (Markdown); catalogue.generated.json is built from them
  world/                 layout (all dimensions), architecture, shelf + book generator, book shader,
                         spine atlas, covers, materials, lights, props, atmosphere
  camera/                path (Catmull-Rom + dwell-at-stops timeline), CameraRig (damped follow, look, roam), Lenis
  interaction/           featured shelves (hover/select), pulled book (GSAP)
  fx/PostStack.tsx       N8AO, depth of field, bloom, AgX, SMAA, vignette, grain
  ui/                    loader, top bar, wing titles, index card, reader, catalogue, minimap
  audio/ambience.ts      synthesised ambient sound (off by default)
scripts/                 asset fetch/pack, preload manifest, Playwright screenshot tour
blender/                 Phase 2: bpy build + bake scripts
```

## Quality presets

`Auto` (default) uses drei's PerformanceMonitor and only steps down if the frame rate stays under ~65 fps.

| Preset | DPR cap | SSAO (N8AO, half-res) | DOF | Moonbeam + full dust | Spot shadows |
|---|---|---|---|---|---|
| High | 2 | high | yes | yes | yes |
| Medium | 1.5 | medium | no | no | yes |
| Low | 1 | off | no | no | yes |

## Performance (measured)

Measured with `node scripts/perf.mjs` on the dev machine (RTX 4060 Laptop, Chromium/ANGLE D3D11) at 1920×1080. "Uncapped" disables vsync to show headroom; the walk test scrolls the whole guided path in 40 s.

| Preset | DPR 1 (uncapped) | DPR 1.5 (uncapped) |
|---|---|---|
| High | 104–135 fps | 63–96 fps |
| Medium | 174–278 fps | 90–138 fps |
| Low | 216–384 fps | — |

Frame pacing on High, vsync on, full walk: 59.7 fps average on a 60 Hz output, p99 frame 19 ms, 2 frames over 50 ms in 41 s.

What keeps it smooth: the hall's lighting is baked (no real-time lights or shadows on architecture), books are instanced in 3 LOD levels per region (~0.5–1.5 M triangles on screen), nothing behind the closed doors is drawn, picture-light shadow maps only re-render when a book moves, and every shader and texture is compiled/uploaded behind the loading screen (including real draws, since ANGLE builds some variants at first draw).

## Screenshots

With the dev server running, `npm run shots` tours the site at 1920×1080 and 390×844 and saves PNGs plus an fps/console report into `shots/`.
