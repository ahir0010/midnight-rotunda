// Exports the static hall + light rig from the running dev server for the Blender bake.
// Usage: npm run dev (other terminal), then node scripts/export-hall.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 800, height: 450 } })
await p.goto(process.env.URL || 'http://localhost:5173/')
await p.waitForSelector('.loader--done', { timeout: 180000 })
const r = await p.evaluate(() => window.__mr.exportHall())
fs.mkdirSync('blender/in', { recursive: true })
fs.writeFileSync('blender/in/hall.glb', Buffer.from(r.glb, 'base64'))
fs.writeFileSync('blender/in/lights.json', JSON.stringify(r.lights, null, 1))
console.log(r.stats.join('\n'))
console.log('lights', r.lights.length, 'glb MB', (Buffer.from(r.glb, 'base64').length / 1e6).toFixed(1))
await b.close()
