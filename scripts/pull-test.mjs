// Frame times while taking a book down (click) and while hovering, after load.
// Usage: npm run dev (other terminal), then node scripts/pull-test.mjs
import { chromium } from 'playwright'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage()
await page.goto(process.env.URL || 'http://localhost:5173/')
await page.waitForSelector('.loader--done', { timeout: 240000 })
await sleep(6000)
await page.evaluate((y) => window.__mr.jump(y), await page.evaluate(() => window.__mr.stops.find((s) => s.id === 'fantasy').scroll))
await sleep(4000)
if (process.env.PRE) { await page.evaluate(process.env.PRE); await sleep(1500) } // optional: code to run first (experiments)
const ids = await page.evaluate(() => [...window.__mr.registry.keys()])
for (const id of ids.slice(2, 4)) {
  let pt
  for (let i = 0; i < 3; i++) { pt = await page.evaluate((x) => window.__mr.bookScreen(x), id); await page.mouse.move(pt.x, pt.y); await sleep(800) }
  await page.evaluate(() => { window.__f = []; window.__ev = []; let l = performance.now(); const t0 = l; const f = (n) => { const d = n - l; window.__f.push(d); if (d > 40) window.__ev.push(`${Math.round(d)}ms@${Math.round(n - t0)}:${window.__mr.store.getState().pullPhase}`); l = n; if (n - t0 < 3500) requestAnimationFrame(f) }; requestAnimationFrame(f) })
  await page.mouse.click(pt.x, pt.y)
  await sleep(3800)
  const r = await page.evaluate(() => ({ phase: window.__mr.store.getState().pullPhase, worst: Math.max(...window.__f), long: window.__ev }))
  console.log(`take down ${id}: ${r.phase}, worst frame ${r.worst.toFixed(0)} ms, long frames [${r.long.join(',')}]`)
  await page.evaluate(() => window.__mr.store.getState().set({ pullPhase: 'returning' }))
  await sleep(3000)
}
await b.close()
