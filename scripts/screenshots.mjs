// Playwright tour: screenshots at 1920×1080 and 390×844 into ./shots.
// Usage: npm run dev (in another terminal), then npm run shots [-- --only=desktop]
import { chromium } from 'playwright'
import fs from 'node:fs'

const URL = process.env.URL || 'http://localhost:5173/'
const only = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1]
const OUT = 'shots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({
  headless: process.env.HEADED ? false : true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'],
})

async function tour(name, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  const logs = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`) })
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`))
  const t0 = Date.now()
  await page.goto(URL)
  await page.waitForSelector('.loader--done', { timeout: 180000 })
  console.log(`${name}: ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  await page.evaluate(() => window.__mr.store.getState().set({ autoQuality: false, quality: 'high' }))
  await sleep(1500)
  const shot = async (file) => { await page.screenshot({ path: `${OUT}/${name}-${file}.png` }); console.log('  ', file) }
  const stops = await page.evaluate(() => window.__mr.stops.map((s) => ({ id: s.id, scroll: s.scroll })))
  const jump = async (y, wait = 3500) => { await page.evaluate((v) => window.__mr.jump(v), y); await sleep(wait) }
  const fps = async () => page.evaluate(() => window.__mr.fps(2500))

  await shot('01-doors')
  const report = { name, fps: {} }
  report.fps.doors = await fps()
  await jump(stops[0].scroll + (stops[1].scroll - stops[0].scroll) * 0.45)
  await shot('02-entering')
  await jump(stops[1].scroll)
  await shot('03-rotunda')
  report.fps.rotunda = await fps()
  for (const s of stops.slice(2)) {
    await jump(s.scroll - 900, 3000)
    await shot(`04-approach-${s.id}`)
    await jump(s.scroll, 3500)
    await shot(`05-shelf-${s.id}`)
    report.fps[s.id] = await fps()
  }
  // interaction at the last wing reached: go back to the first wing
  const first = stops[2]
  await jump(first.scroll, 3500)
  const bookId = await page.evaluate((w) => {
    const st = window.__mr.store.getState()
    return w
  }, first.id)
  void bookId
  // aim twice: moving the mouse nudges the camera slightly, so re-read the spine position once it settles
  for (let i = 0; i < 2; i++) { const pt = await page.evaluate(() => window.__mr.bookScreen('ashen-wing-accord')); if (pt && !mobile) await page.mouse.move(pt.x, pt.y); await sleep(900) }
  const target = await page.evaluate(() => window.__mr.bookScreen('ashen-wing-accord'))
  if (target) {
    if (mobile) {
      await page.touchscreen.tap(target.x, target.y); await sleep(600)
      await shot('06-hover')
      await page.touchscreen.tap(target.x, target.y)
    } else {
      // hover a neighbouring uncatalogued spine first, then the catalogued one
      await page.mouse.move(target.x + 60, target.y); await sleep(500)
      await shot('06a-hover-uncatalogued')
      await page.mouse.move(target.x, target.y); await sleep(500)
      await shot('06-hover')
      await page.mouse.click(target.x, target.y)
    }
    await sleep(2200)
    await shot('07-pulled')
    await page.evaluate(() => window.__mr.store.getState().set({ pullPhase: 'opening' }))
    await sleep(2600)
    await shot('08-reader')
    await page.keyboard.press('ArrowRight'); await sleep(350)
    await shot('09-page-turn')
    await sleep(900)
    await page.keyboard.press('Escape'); await sleep(2600)
    await shot('10-returned')
  } else console.log('  ! book not on screen')
  await page.evaluate(() => window.__mr.store.getState().set({ catalogueOpen: true }))
  await sleep(700)
  await shot('11-catalogue')
  fs.writeFileSync(`${OUT}/${name}-report.json`, JSON.stringify({ ...report, logs: logs.slice(0, 60) }, null, 2))
  console.log(`  fps`, Object.entries(report.fps).map(([k, v]) => `${k}:${v.toFixed(0)}`).join(' '))
  if (logs.length) console.log('  console:', logs.slice(0, 15).join('\n  '))
  await ctx.close()
}

if (!only || only === 'desktop') await tour('desktop', { width: 1920, height: 1080 }, false)
if (!only || only === 'mobile') await tour('mobile', { width: 390, height: 844 }, true)
await browser.close()
