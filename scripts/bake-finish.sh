#!/usr/bin/env bash
# After blender/bake_hall.py: compress the baked hall and encode its lightmaps for the web.
set -e
KTX=${KTX:-"/c/Program Files/KTX-Software/bin/ktx.exe"}
cd public/assets/baked
npx gltf-transform meshopt hall.raw.glb hall.glb
for f in lm_*.png; do
  "$KTX" create --format R8G8B8_UNORM --assign-tf linear --encode uastc --uastc-quality 3 --uastc-rdo --uastc-rdo-l 0.4 --zstd 18 --generate-mipmap "$f" "${f%.png}.ktx2"
  echo "ok ${f%.png}.ktx2"
done
cd ../../..
node scripts/build-preload.mjs
