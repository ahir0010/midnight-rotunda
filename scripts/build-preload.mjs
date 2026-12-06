// Writes public/assets/preload.json: every asset URL with its byte size, split into the
// critical set (needed for the first view) and the background set (streams in afterwards).
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve('public')
const critical = [], background = []
const add = (list, rel) => { const f = path.join(root, rel); if (fs.existsSync(f)) list.push({ url: '/' + rel.split(path.sep).join('/'), bytes: fs.statSync(f).size }) }
for (const id of fs.readdirSync(path.join(root, 'assets/textures'))) for (const m of ['diff', 'nor', 'arm']) add(critical, `assets/textures/${id}/${m}.ktx2`)
add(critical, 'basis/basis_transcoder.js'); add(critical, 'basis/basis_transcoder.wasm')
add(background, 'assets/textures/brown_leather/diff.jpg')
for (const f of fs.readdirSync(path.join(root, 'assets/hdri'))) add(critical, `assets/hdri/${f}`)
if (fs.existsSync(path.join(root, 'assets/baked'))) for (const f of fs.readdirSync(path.join(root, 'assets/baked'))) if (/^(hall.glb|lm_.*.ktx2)$/.test(f)) add(/^lm_(rotunda|rotunda-shelves|vestibule)./.test(f) || f === 'hall.glb' ? critical : background, `assets/baked/${f}`)
for (const f of fs.readdirSync(path.join(root, 'assets/glb'))) add(f.startsWith('Chandelier') ? critical : background, `assets/glb/${f}`)
fs.writeFileSync(path.join(root, 'assets/preload.json'), JSON.stringify({ critical, background }, null, 1))
const mb = (l) => (l.reduce((a, b) => a + b.bytes, 0) / 1e6).toFixed(1)
console.log(`critical ${critical.length} files ${mb(critical)} MB, background ${background.length} files ${mb(background)} MB`)
