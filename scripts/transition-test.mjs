// Frame times across the whole reading flow: take a book down, open it, turn pages, close it, take the next one.
// Usage: npm run dev (other terminal), then node scripts/transition-test.mjs
import { chromium } from 'playwright'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage()
await page.goto(process.env.URL || 'http://localhost:5173/')
await page.waitForSelector('.loader--done', { timeout: 240000 })
await sleep(6000)
await page.evaluate((y) => window.__mr.jump(y), await page.evaluate(() => window.__mr.stops.find((s) => s.id === 'fantasy').scroll))
await sleep(4000)
const ids = await page.evaluate(async () => { const { bookById } = await import('/src/content/index.ts'); return [...window.__mr.registry.keys()].filter((k) => bookById(k)?.readable && bookById(k).kind === 'summary').filter((k) => { const p = window.__mr.bookScreen(k); return p && p.x > 250 && p.x < 1700 && p.y > 150 && p.y < 950 }) })
console.log('readable books in view:', ids.length)
const mark = (name) => page.evaluate((n) => { window.__ph = n }, name)
const watch = () => page.evaluate(() => { window.__f = []; window.__ev = []; let l = performance.now(); const f = (n) => { const d = n - l; l = n; window.__f.push(d); if (d > 40) window.__ev.push(`${Math.round(d)}ms@${window.__ph}`); if (!window.__stop) requestAnimationFrame(f) }; window.__stop = false; requestAnimationFrame(f) })
const report = async (label) => { const r = await page.evaluate(() => { window.__stop = true; return { worst: Math.max(...window.__f.slice(1)), ev: window.__ev } }); console.log(`${label}: worst frame ${r.worst.toFixed(0)} ms ${r.ev.length ? '| long: ' + r.ev.join(', ') : ''}`) }
for (const id of ids.slice(0, 3)) {
  let pt
  for (let i = 0; i < 3; i++) { pt = await page.evaluate((x) => window.__mr.bookScreen(x), id); await page.mouse.move(pt.x, pt.y); await sleep(700) }
  await watch(); await mark('take-down')
  await page.mouse.click(pt.x, pt.y); await sleep(2800)
  await mark('open'); await page.click('.index-card.is-visible .btn--solid'); await sleep(3200)
  await mark('turn'); for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await sleep(1100) }
  await mark('close'); await page.keyboard.press('Escape'); await sleep(3500)
  await report(id)
}
await b.close()
