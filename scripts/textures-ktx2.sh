#!/usr/bin/env bash
# Encode the PBR textures (.cache/textures/<id>/{diff,nor,arm}.jpg, from `npm run assets:fetch`) to KTX2:
# UASTC + RDO + zstd with a full mip chain, into public/assets/textures/<id>/. Needs KTX-Software 4.x.
KTX=${KTX:-"/c/Program Files/KTX-Software/bin/ktx.exe"}
SKIP="velour_velvet fabric_leather_01"
enc() {
  local f=$1 id=$(basename "$(dirname "$1")") m=$(basename "$1" .jpg)
  local out=public/assets/textures/$id/$m.ktx2 fmt=R8G8B8_UNORM tf=linear q=2
  [ "$m" = diff ] && { fmt=R8G8B8_SRGB; tf=srgb; }
  [ "$m" = nor ] && q=3
  [ -f "$out" ] && [ "$out" -nt "$f" ] && return
  mkdir -p "$(dirname "$out")"
  "$KTX" create --format $fmt --assign-tf $tf --encode uastc --uastc-quality $q --uastc-rdo --uastc-rdo-l 1.0 --zstd 18 --generate-mipmap "$f" "$out" && echo "ok $out"
}
export -f enc; export KTX
for s in $SKIP; do EXCL="$EXCL -not -path '*/$s/*'"; done
eval find .cache/textures -name "'*.jpg'" $EXCL | xargs -P 6 -I{} bash -c 'enc {}'
# the leather diffuse is also read by the cover generator (canvas), so ship it as JPEG too
cp .cache/textures/brown_leather/diff.jpg public/assets/textures/brown_leather/diff.jpg
