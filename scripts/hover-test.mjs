// Hover responsiveness: how long from the pointer reaching a spine until it is highlighted, and the
// frame times around it. Usage: npm run dev (other terminal), then node scripts/hover-test.mjs
import { chromium } from 'playwright'
const URL = process.env.URL || 'http://localhost:5173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage()
await page.goto(URL)
await page.waitForSelector('.loader--done', { timeout: 240000 })
await sleep(6000)
const stop = await page.evaluate(() => window.__mr.stops.find((s) => s.id === 'fantasy').scroll)
await page.evaluate((y) => window.__mr.jump(y), stop)
await sleep(4000)
const ids = await page.evaluate(() => [...window.__mr.registry.keys()])
const results = []
for (const [id, dx] of [...ids.slice(0, 6).map((i) => [i, 0]), [ids[1], 90], [ids[2], 90], [ids[3], -90]]) {
  // aim twice: the mouse shifts the camera a little (mouse-look)
  let pt
  for (let i = 0; i < 2; i++) { pt = await page.evaluate((b) => window.__mr.bookScreen(b), id); await page.mouse.move(pt.x + 200, pt.y - 150); await sleep(700) }
  pt = await page.evaluate((b) => window.__mr.bookScreen(b), id)
  await page.evaluate(() => {
    window.__hv = { t0: performance.now(), lit: null, frames: [] }
    let last = performance.now()
    const f = (n) => {
      window.__hv.frames.push(n - last); last = n
      const h = window.__mr.store.getState().hovered
      if (h && window.__hv.lit === null) window.__hv.lit = n - window.__hv.t0
      if (n - window.__hv.t0 < 2500) requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
  })
  await page.mouse.move(pt.x + dx, pt.y, { steps: 3 })
  await sleep(2700)
  const r = await page.evaluate(() => ({ lit: window.__hv.lit, max: Math.max(...window.__hv.frames), long: window.__hv.frames.filter((x) => x > 25).map(Math.round), label: !!document.querySelector('.hover-label') }))
  results.push({ id, dx, ...r })
  console.log(`${(dx ? "plain spine next to " : "") + id}`.padEnd(48) + ` highlighted after ${r.lit?.toFixed(0) ?? 'never'} ms, worst frame ${r.max.toFixed(0)} ms, long frames [${r.long.join(',')}], label ${r.label}`)
}
await browser.close()
