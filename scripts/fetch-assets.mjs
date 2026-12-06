// Downloads the CC0 assets used by the library from Poly Haven (https://polyhaven.com, CC0).
// Run: npm run assets:fetch   (re-running skips files that already exist)
import fs from 'node:fs'
import path from 'node:path'

const OUT = path.resolve('public/assets')
const UA = { 'User-Agent': 'midnight-rotunda-asset-fetch' }
const RES = process.env.RES || '2k'

// id -> what it is used for (also written to assets-manifest.json for CREDITS)
export const TEXTURES = {
  smoked_walnut_veneer: 'Shelving carcasses, wainscot',
  black_walnut_veneer_01: 'Shelf boards, desks',
  herringbone_parquet: 'Wing floors',
  marble_01: 'Rotunda floor inlay',
  marble_tiles: 'Rotunda floor ring',
  plastered_wall: 'Walls',
  white_plaster_02: 'Dome and vaults',
  brown_leather: 'Book covers (leather)',
  fabric_leather_01: 'Book covers (cloth)',
  metal_plate: 'Brass wear (roughness only)',
  velour_velvet: 'Curtains / runners',
}
export const MODELS = {
  Chandelier_02: 'Rotunda chandeliers',
  desk_lamp_arm_01: 'Reading-desk lamps',
  vintage_grandfather_clock_01: 'Rotunda clock',
  WoodenTable_02: 'Reading tables',
  ArmChair_01: 'Reading chairs',
  large_castle_door: 'Great doors',
  marble_bust_01: 'Busts in niches',
  brass_candleholders: 'Desk props',
  magnifying_glass_01: 'Desk props',
  round_spectacles: 'Desk props',
  seadogs_compass: 'Salt & Sorcery prop',
  dutch_ship_medium: 'Salt & Sorcery centrepiece',
  antique_estoc: 'Crowns of Thorn prop',
  kite_shield: 'Wings & War prop',
  ornate_medieval_dagger: 'Silk & Shadow prop',
  vintage_oil_lamp: 'Shelf-end lamps',
  wooden_ladder: 'Library ladders',
  mantel_clock_01: 'Desk clock',
}
export const HDRIS = { reading_room: 'Environment reflections' }

async function getJSON(url) {
  const r = await fetch(url, { headers: UA })
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  return r.json()
}
async function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return 0
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const r = await fetch(url, { headers: UA })
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  const buf = Buffer.from(await r.arrayBuffer())
  fs.writeFileSync(dest, buf)
  return buf.length
}

let total = 0
const manifest = []

for (const [id, use] of Object.entries(TEXTURES)) {
  const f = await getJSON(`https://api.polyhaven.com/files/${id}`)
  const maps = { diff: f.Diffuse, nor: f.nor_gl, arm: f.arm }
  for (const [k, m] of Object.entries(maps)) {
    const e = m?.[RES]?.jpg
    if (!e) { console.warn(`  ! ${id} has no ${k} ${RES}`); continue }
    total += await download(e.url, path.resolve('.cache/textures', id, `${k}.jpg`)) // sources; scripts/textures-ktx2.sh encodes them
  }
  manifest.push({ type: 'texture', id, use, url: `https://polyhaven.com/a/${id}`, license: 'CC0' })
  console.log('texture', id)
}

for (const [id, use] of Object.entries(MODELS)) {
  const f = await getJSON(`https://api.polyhaven.com/files/${id}`)
  const g = f.gltf?.[RES]?.gltf ?? f.gltf?.['1k']?.gltf
  if (!g) { console.warn('  ! no gltf for', id); continue }
  const dir = path.resolve('.cache/models', id) // raw glTF; scripts/pack-models.sh writes public/assets/glb
  total += await download(g.url, path.join(dir, `${id}.gltf`))
  for (const [rel, inc] of Object.entries(g.include ?? {})) total += await download(inc.url, path.join(dir, rel))
  manifest.push({ type: 'model', id, use, url: `https://polyhaven.com/a/${id}`, license: 'CC0' })
  console.log('model', id)
}

for (const [id, use] of Object.entries(HDRIS)) {
  const f = await getJSON(`https://api.polyhaven.com/files/${id}`)
  const e = f.hdri?.['2k']?.hdr
  total += await download(e.url, path.join(OUT, 'hdri', `${id}_2k.hdr`))
  manifest.push({ type: 'hdri', id, use, url: `https://polyhaven.com/a/${id}`, license: 'CC0' })
  console.log('hdri', id)
}

fs.writeFileSync(path.join(OUT, 'assets-manifest.json'), JSON.stringify(manifest, null, 2))
console.log(`done, ${(total / 1e6).toFixed(1)} MB downloaded`)
