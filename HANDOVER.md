# Handover: The Midnight Rotunda

Read this first in a new session, then `README.md` (architecture, pipelines, commands) and `blender/README.md` (the bake).

## What it is

A walkable 3D library at night (Vite + React 19 + TypeScript + three.js r187 via React Three Fiber, drei, postprocessing, GSAP, Lenis, Zustand). Scrolling walks a camera path from the great doors through a domed rotunda into two wings (Fantasy and Science Fiction; the other two arches are sealed with doors). You hover a spine (it turns grey and lifts), take a book down, read the index card, and open it in a paginated two-page reader. Desktop-first; **the mobile pass is on hold until the owner asks for it.**

## State (all committed on `master`)

- `f8fc39c`: Phase 1 + 2. World, camera, interaction, UI; Cycles-baked lighting; KTX2 textures; LOD; performance work.
- `7d2edab`: 40 original books, ten per wing (Markdown in `src/content/books/`), lazy-loaded text, paginated reader, on-demand covers.

Run: `npm install && npm run dev` (http://localhost:5173). Build: `npm run build`.

## Key files

| Area | Files |
|---|---|
| Dimensions and camera path | `src/world/layout.ts`, `src/camera/path.ts`, `src/camera/CameraRig.tsx` |
| Baked hall | `src/world/BakedHall.tsx` (lightmaps, direct lights off via `#undef RE_Direct`), `blender/bake_hall.py`, `scripts/export-hall.mjs`, `scripts/bake-finish.sh` |
| Books on shelves | `src/world/shelves.ts` (generator + featured-case slots), `bookMaterial.ts` (spine shader), `spineAtlas.ts`, `Shelving.tsx` (3-level LOD, door culling) |
| Interaction | `src/interaction/FeaturedShelves.tsx` (hover/click, near-tie picks the catalogued book), `PulledBook.tsx` (GSAP pull/open), `src/world/covers.ts` (canvas covers, LRU of 4) |
| Reader | `src/ui/Reader.tsx` (CSS-column pagination, position memory, turn staging), page curl in `src/ui/PageCurl.ts`, `curlTurn.ts`, `pageRaster.ts`; styles in `src/styles.css` (search "paginated reader", "page curl") |
| Books | `src/content/books/*.md`, `scripts/build-books.mjs` (also runs as a Vite plugin), `src/content/index.ts` (`loadBookText`, `prefetchBook`), optional `scripts/draft-book.mjs` (Claude API) |
| Smoothness | `src/world/prewarm.ts`, plus `ReadySignal` in `src/Experience.tsx` (compile + real draw behind the loader) |
| Tests | `scripts/screenshots.mjs` (`npm run shots`), `scripts/curl-test.mjs` (page curl), `scripts/perf.mjs` (`VSYNC=1`, `WALK_ONLY=1`, `PRESETS=high` and `--dpr=1.5` options) |

## Measured (RTX 4060 laptop, 1920×1080)

- **Uncapped fps:** High 104–135 (DPR 1), 63–96 (DPR 1.5); Medium 174–278; Low 216–384.
- **Full walk on High, vsync:** 59.7 fps on a 60 Hz output, p99 frame 19 ms, about 3 frames over 50 ms.
- **The owner's target is a steady 70–100 fps with no hitches.** It doesn't need to reach 120.

## Lessons that cost time (don't repeat them)

- **Any new material or shader variant must be pre-warmed.** `compileAsync` alone isn't enough on ANGLE/D3D11: draw it once behind the loader, with matching shadow flags and the linear render target. See `prewarm.ts`.
- **Never cache many large canvases.** Chrome keeps them in GPU memory; 40 covers exhausted 8 GB of VRAM.
- **Changing a light's `castShadow` or the light count at runtime recompiles every shader.** Decide up front.
- **Heredocs in Bash ate backslashes in regexes.** Use the Edit tool for code containing `\`.
- **Kill the old dev server before starting another.** `TaskStop` can leave the Node child process on port 5173.
- **A Playwright mouse move shifts the camera slightly (mouse-look).** Re-aim before clicking a book in tests.

## Real books and smooth hover (done, 2026-12-05; session 2)

- **Hover lag fixed.** Hovering a catalogued book froze the page for about 1.8 s: the cover's bump map drew every tooling stroke through `ctx.filter = blur` (about 1.7 s of GPU time). Tooling is now drawn sharp and blurred once. Covers are built a step per frame (`prepareCoverInSteps`, a generator in `covers.ts`) and uploaded one texture per frame. The leather grain is pre-tiled once (`grainTile`), and the soft wear is drawn at quarter resolution.
- **First-use hitches moved behind the loader** (in `ReadySignal`, `Experience.tsx`): Chrome's 2D canvas pipelines for a cover (`warmCoverPipelines`), the pulled book's 3D cover materials (`makeWarmBook`), and the index card's first paint (a 1% opacity copy, `.index-card--warm`). The reader no longer lays out a book while it is coming off the shelf.
- **Browsing stutter fixed (later):** the hover label moved with the mouse over a live backdrop blur (re-blurred every move) and rendered through React on each move; sweeping across a row started a cover build per spine crossed. Now the label moves by direct style updates with no blur, a cover is prepared only after the pointer rests on a book for 180 ms, and only one builds at a time. `scripts/sweep-test.mjs`: previously 117 slow frames (worst 283 ms), now 1 (33 ms). Books you can open are shelved first, at eye level.
- **Measured** with `scripts/hover-test.mjs` and `scripts/pull-test.mjs`: hover lights up in under 30 ms and taking a book down is smooth (no frame over 17 ms), first time included. One 80–100 ms frame remains, once per session, about 0.5 s after the first book is held (static scene).
- **Real books:** `src/content/shelf-list.json` lists 334 real novels (title, author, year, series, pages). `build-books.mjs` shelves each as `readable: false` until `src/content/books/<slug-of-title>.md` (its summary, `kind: summary`) exists; the list's facts are merged in. `BookMeta` gained `kind`, `readable`, `year` and `series`. The index card shows Published and Series and "Summary coming soon"; the reader title page notes "A chapter-by-chapter summary · first published …".
- **Featured cases** are now five bays (4.75 m) and hold every book of their wing (374 in total, none decorative): real novels first, by author and series in publication order, from eye level outward (`caseOrder`, `packCase` in `shelves.ts`). The rest of the library stays decoration. At today's density about 5,000 books sit at reachable height, but only the featured cases can be interacted with.
- **Spine atlas** cells are now 64×512 (drawn in a 128×1024 space), so about 450 titles fit in 4096×4096.
- **Next (session 3):** write the 334 summaries (Sonnet, or `scripts/draft-book.mjs` adapted for summaries with the Batch API). The 40 original stories are still shelved as readable demos; remove them when the summaries land.

## Layout downsize (done, 2026-12-05; session 1 of the "real books" plan)

- **Two wings:** `fantasy` (−72°) and `sci-fi` (+72°), in `WINGS` in `src/world/layout.ts`. The arches at ±144° are sealed with a pair of closed walnut doors (`SEALED_ANGLES`, `SealedDoors` in `Architecture.tsx`). `ARCH_ANGLES` is every arch in the ring, open or sealed.
- **Books on the rotunda ground floor only.** Both galleries above are lined with panelled cabinets (`buildCabinet` in `shelves.ts`).
- **Tome-sized books:** 1.5× taller and 1.9× thicker (`TOME_H`, `TOME_T`), with rows spaced to match (`ROW_PITCH` 0.56 m). About a third of rows stop short and there are more gaps. `bookSize()` and the held-book distances in `PulledBook.tsx` were scaled to match.
- **Book count:** about 12,400 spines (from about 91,000): about 5,900 on the rotunda ground floor, about 3,000 per wing and about 450 in the two featured cases. The 40 existing books are all `genre: fantasy`. The Science Fiction featured case has no catalogued books yet.
- **Lighting re-baked** for the new layout (groups `rotunda`, `rotunda-shelves`, `vestibule`, `fantasy`, `sci-fi`). The bake took about 5½ minutes in total.
- **Measured** (High, DPR 1): 209–269 fps uncapped at the stops (previously 104–135). The full walk with vsync ran at 59.1 fps, p99 frame 19 ms, 3 frames over 50 ms, the same as before. Uncapped headless runs show spikes (1% lows) both before and after the change, so read the vsync figures.
- **Dev helper:** `__mr.lookFrom(x, z, yaw, pitch)` switches to free roam and stands the camera at any point (for screenshots).
- **Next (session 2):** make every book within reach (the eye-level band) a real catalogued book, about 300–500 in all, with high shelves as decoration. Add a summary layout to the reader. Then write the summaries with Sonnet, or with the API batch script.

## Page curl (done, 2026-12-05; not committed: this folder has no `.git`)

Apple Books-style page turns are in the reader. The prototype in `docs/page-curl-prototype.html` remains as a reference.

- **How it works:** the DOM reader is unchanged and stays crisp and selectable. When a turn starts, `Reader.tsx` lays out the target spread in a hidden "stage" inside `.spread`. `curlTurn.ts` paints three faces into canvases: the outgoing page, the back of the leaf and the page beneath. `PageCurl.ts` (plain three.js, one WebGL context for the app's lifetime, pre-warmed when the reader opens) bends the leaf around a cylinder on a full-viewport overlay. The overlay appears only once the page moves. It fades out over 140 ms in the same commit that shows the new spread.
- **Painting (`pageRaster.ts`):** text is not re-laid out. Each word is drawn at its own Range rect in its computed font, so justification, hyphenation (split where the line changes), the drop cap (`::first-letter` style), letter-spacing and running heads match exactly. The paper (gradients, SVG noise, inset shadows) repeats `.page` in `styles.css`; **if that CSS changes, change `paper()` too.** About 8 ms for three faces at DPR 1–1.5.
- **Inputs:** grab zones on the outer 10% of each page (`.edge`); drag, or tap to turn. Release past a quarter of the page or flick to finish. Arrow keys, buttons and contents links play a 0.8 s arched turn. A key pressed during a turn hurries it and queues the next. Reduced motion, single-page layout and no WebGL get a 260 ms fade.
- **Verified** with `node scripts/curl-test.mjs [--dpr=1.5] [--vsync]` (set `URL` if the server isn't on 5173). It compares painted faces with the DOM per pixel: the contents page matches to 1.5/255 mean, text pages to 5/255 (canvas grayscale anti-aliasing is a touch lighter, which the fade hides). It also takes mid-turn shots in slow motion (`__mr.curlSlow`) into `shots/curl/` and times frames. Results: at DPR 1.5 with vsync, 60 fps through ten turns, worst frame 16.8 ms. Uncapped, turning costs nothing measurable over the reader sitting still.
- **Lessons:** three allocates immutable texture storage, so a canvas that changes size needs `texture.dispose()` (see `PageCurl.begin`). An opaque 2D canvas (`alpha: false`) gets LCD text anti-aliasing with colour fringes, so keep it transparent. Restoring the canvas context with `ctx.restore()` resets `ctx.font`, so don't cache font state across it.
- **The hall pauses behind the reader** (`PauseBehindReader` in `src/Experience.tsx`): 0.7 s after the reader opens, the R3F loop switches to `demand` (a resize still redraws), and it switches back to `always` on close, keeping the clock time. With it, turns at DPR 1.5 run at about 1,800 fps uncapped (p99 1 ms, previously 65 fps with p99 58 ms), so a 60–120 Hz display is never the limit. Mouse-look and dust freeze while reading, which is not noticeable behind the dark reader backdrop.
- **Follow-ups:** mobile and single-page turns still fade (the mobile pass is on hold).

## Other open items

- The mobile pass (on hold).
- The first view loads about 110 MB, so the target of under 4 s is missed on typical connections. KTX2 and streaming the wings helped; 1K textures for distant surfaces would help further.
- The wings are a bit dark and warm; the gold foil on a pulled book reads as pale print rather than metal; the door panels are flat.
- A chapter that ends on a left-hand page leaves the facing page blank (normal in books, but could get an ornament).
