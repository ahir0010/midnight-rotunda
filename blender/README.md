# Blender bake

`bake_hall.py` lights the library in Cycles and writes lightmaps for the site.

**Input:** `blender/in/hall.glb` and `blender/in/lights.json`, exported from the running site by `scripts/export-hall.mjs`. The export contains the exact static geometry the site renders: architecture, merged shelf carcasses with their texture UVs, a box per book (about 12k) as occluders, and every lamp with its intensity.

**What it does:**
1. Gives each surface an approximate albedo for colour bleeding, and makes the lunette glass emissive.
2. Recreates the lights. Units are converted from candela (three.js) to watts with the same scale K = 100 used on the site.
3. Splits the hall into bake groups: `rotunda`, `rotunda-shelves`, `vestibule` and the two wings (`fantasy`, `sci-fi`). For each group it creates a shared lightmap UV atlas (Smart UV Project + pack) and bakes **full diffuse irradiance** (direct + indirect, soft shadows) with OptiX on the GPU.
4. Applies a light 3×3 denoise, then encodes `sqrt(L / scale)` to 8-bit PNG. The per-group `scale` is written to `public/assets/baked/lightmaps.json`.
5. Exports `public/assets/baked/hall.raw.glb` with UV0 (textures) and UV1 (lightmap). Material names are `key@group`.

On the site (`src/world/BakedHall.tsx`), baked surfaces skip real-time direct lights and add the decoded lightmap. Brass and gilt stay real-time for their highlights, and the books stay real-time. Each group streams on its own: the rotunda and vestibule load first, and the wings switch over when their lightmaps arrive.

Arguments: `--samples N`, `--groups a,b`, `--size-scale 0.5` (quick previews).
