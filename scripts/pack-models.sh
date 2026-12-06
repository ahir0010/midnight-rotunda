#!/usr/bin/env bash
# Packs the raw Poly Haven glTFs in .cache/models into compressed GLBs (meshopt + webp).
set -e
mkdir -p public/assets/glb
for d in .cache/models/*/; do id=$(basename "$d"); size=1024
  case $id in large_castle_door|Chandelier_02|vintage_grandfather_clock_01|desk_lamp_arm_01|WoodenTable_02|ArmChair_01) size=2048;; esac
  npx gltf-transform optimize "$d$id.gltf" "public/assets/glb/$id.glb" --compress meshopt --texture-compress webp --texture-size $size --simplify false
done
