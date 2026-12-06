// Frame-rate measurement on the real GPU: headed Chromium with vsync and the frame-rate cap disabled,
// so the numbers are uncapped. For each preset and each stop it records fps (mean, 1% low) and renderer stats.
// Usage: npm run dev (other terminal), then node scripts/perf.mjs [--dpr=1.5] [--size=1920x1080]
import { chromium } from 'playwright'
import fs from 'node:fs'

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d
const DPR = Number(arg('dpr', '1'))
const [W, H] = arg('size', '1920x1080').split('x').map(Number)
const URL = process.env.URL || 'http://localhost:5173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({
  headless: true,
  args: [...(process.env.VSYNC ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit']), '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
})
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
const page = await ctx.newPage()
const t0 = Date.now()
await page.goto(URL)
await page.waitForSelector('.loader--done', { timeout: 240000 })
const loadSeconds = (Date.now() - t0) / 1000
await sleep(20000) // let background assets land and be pre-warmed

const stops = await page.evaluate(() => window.__mr.stops.map((s) => ({ id: s.id, scroll: s.scroll })))
const rows = []
for (const q of process.env.WALK_ONLY ? [] : (process.env.PRESETS ?? 'high,medium,low').split(',')) {
  await page.evaluate((qq) => window.__mr.store.getState().set({ autoQuality: false, quality: qq }), q)
  await sleep(2500)
  for (const s of stops) {
    await page.evaluate((y) => window.__mr.jump(y), s.scroll)
    await sleep(3000)
    const r = await page.evaluate(() => new Promise((res) => {
      const times = []
      let last = performance.now()
      const t0 = last
      const f = () => {
        const now = performance.now(); times.push(now - last); last = now
        if (now - t0 < 4000) requestAnimationFrame(f)
        else {
          times.sort((a, b) => a - b)
          const mean = times.reduce((a, b) => a + b, 0) / times.length
          const p99 = times[Math.floor(times.length * 0.99)]
          const info = window.__mr.gl.info.render
          res({ fps: 1000 / mean, low1: 1000 / p99, calls: info.calls, tris: info.triangles, px: window.__mr.gl.getPixelRatio() })
        }
      }
      requestAnimationFrame(f)
    }))
    rows.push({ preset: q, stop: s.id, ...r })
    console.log(`${q.padEnd(6)} ${s.id.padEnd(14)} ${r.fps.toFixed(0).padStart(4)} fps  1%low ${r.low1.toFixed(0).padStart(4)}  calls ${r.calls}  tris ${(r.tris / 1e6).toFixed(2)}M  dpr ${r.px}`)
  }
}
// full guided walk (doors -> last wing) in 40 s: frame pacing while moving
await page.evaluate(() => window.__mr.store.getState().set({ quality: 'high' }))
await page.evaluate(() => window.__mr.jump(0)); await sleep(3000)
const walk = await page.evaluate(() => new Promise((res) => {
  const t = []; let last = performance.now(); const t0 = last
  const end = window.__mr.stops[window.__mr.stops.length - 1].scroll
  window.__mr.lenis.scrollTo(end, { duration: 40, easing: (x) => x, force: true })
  const f = () => { const n = performance.now(); t.push(n - last); last = n; if (n - t0 < 41000) requestAnimationFrame(f); else {
    t.sort((a, b) => a - b)
    res({ fps: t.length / 41, p99: t[Math.floor(t.length * 0.99)], max: t[t.length - 1], over25: t.filter((x) => x > 25).length, over50: t.filter((x) => x > 50).length }) } }
  requestAnimationFrame(f)
}))
console.log('walk (high):', JSON.stringify(walk))
fs.mkdirSync('shots', { recursive: true })
fs.writeFileSync(`shots/perf-${W}x${H}@${DPR}${process.env.VSYNC ? '-vsync' : ''}.json`, JSON.stringify({ loadSeconds, rows, walk, vsync: !!process.env.VSYNC }, null, 2))
console.log(`ready in ${loadSeconds.toFixed(1)}s (local dev server)`)
await browser.close()
