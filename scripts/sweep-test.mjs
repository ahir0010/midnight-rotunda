// Hover stress test: sweep the pointer back and forth across the featured case (the way people
// actually browse), resting briefly on books, and report frame times.
// Usage: npm run dev (other terminal), then node scripts/sweep-test.mjs
import { chromium } from 'playwright'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage()
await page.goto(process.env.URL || 'http://localhost:5173/')
await page.waitForSelector('.loader--done', { timeout: 240000 })
await sleep(6000)
await page.evaluate((y) => window.__mr.jump(y), await page.evaluate(() => window.__mr.stops.find((s) => s.id === 'fantasy').scroll))
await sleep(4000)
await page.evaluate(() => { window.__f = []; let l = performance.now(); const t0 = l; const f = (n) => { window.__f.push(n - l); l = n; if (n - t0 < 9000) requestAnimationFrame(f) }; requestAnimationFrame(f) })
// three sweeps across eye-level rows, then slow browsing with rests on books
for (const y of [430, 560, 690]) { for (let x = 300; x <= 1620; x += 40) { await page.mouse.move(x, y); await sleep(16) } }
for (let i = 0; i < 12; i++) { await page.mouse.move(400 + i * 95, 520 + (i % 3) * 120, { steps: 4 }); await sleep(350) }
await sleep(1500)
const r = await page.evaluate(() => { const t = window.__f.slice(1); return { frames: t.length, worst: Math.max(...t), over25: t.filter((x) => x > 25).length, over50: t.filter((x) => x > 50).length, long: t.filter((x) => x > 25).map(Math.round).slice(0, 20) } })
console.log(`sweep: ${r.frames} frames, worst ${r.worst.toFixed(0)} ms, frames >25 ms: ${r.over25}, >50 ms: ${r.over50}  [${r.long.join(',')}]`)
await b.close()
