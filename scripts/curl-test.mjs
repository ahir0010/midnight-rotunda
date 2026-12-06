// Page-curl check: compares each painted page face with the DOM page, takes screenshots mid-turn
// (keyboard turn, drag from the corner, backward turn) and measures frame times during turns.
// Usage: npm run dev (other terminal), then node scripts/curl-test.mjs [--dpr=1.5] [--vsync]
import { chromium } from 'playwright'
import fs from 'node:fs'

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d
const DPR = Number(arg('dpr', '1'))
const VSYNC = process.argv.includes('--vsync')
const URL = process.env.URL || 'http://localhost:5173/'
const BOOK = arg('book', 'ashen-wing-accord')
const OUT = 'shots/curl'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({
  headless: true,
  args: [...(VSYNC ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit']), '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: DPR })
const page = await ctx.newPage()
const logs = []
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`) })
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`))
await page.goto(URL)
await page.waitForSelector('.loader--done', { timeout: 240000 })
await sleep(4000)
await page.evaluate((id) => window.__mr.store.getState().set({ pulledBookId: id, pullPhase: 'open', readerOpen: true }), BOOK)
await page.waitForSelector('.reader.is-open .flow')
await sleep(2500)
const tag = `@${DPR}`
const shot = (f) => page.screenshot({ path: `${OUT}/${f}${tag}.png` })

// 1. fidelity: painted face vs the DOM page, per pixel
async function fidelity(side, name) {
  const { box, url } = await page.evaluate((s) => window.__mr.paintPage(s), side)
  const dom = await page.screenshot({ clip: { x: box.x, y: box.y, width: box.w, height: box.h }, scale: 'device' })
  const r = await page.evaluate(async ({ a, b }) => {
    const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = src })
    const [ia, ib] = await Promise.all([load(a), load(b)])
    const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height)
    const px = (img) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data }
    const A = px(ia), B = px(ib)
    const d = document.createElement('canvas'); d.width = w; d.height = h
    const dx = d.getContext('2d'), out = dx.createImageData(w, h)
    let sum = 0, big = 0
    for (let i = 0; i < A.length; i += 4) {
      const e = (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2])) / 3
      sum += e; if (e > 40) big++
      out.data[i] = out.data[i + 1] = out.data[i + 2] = 255 - Math.min(255, e * 4); out.data[i + 3] = 255
    }
    dx.putImageData(out, 0, 0)
    return { w, h, sizeA: [ia.width, ia.height], sizeB: [ib.width, ib.height], mean: sum / (w * h), bigPct: (100 * big) / (w * h), diff: d.toDataURL() }
  }, { a: url, b: 'data:image/png;base64,' + dom.toString('base64') })
  fs.writeFileSync(`${OUT}/${name}-painted${tag}.png`, Buffer.from(url.split(',')[1], 'base64'))
  fs.writeFileSync(`${OUT}/${name}-dom${tag}.png`, dom)
  fs.writeFileSync(`${OUT}/${name}-diff${tag}.png`, Buffer.from(r.diff.split(',')[1], 'base64'))
  console.log(`fidelity ${name}: size painted ${r.sizeA} dom ${r.sizeB}; mean |diff| ${r.mean.toFixed(2)}/255, pixels off by >40: ${r.bigPct.toFixed(3)}%`)
}
await shot('00-rest')
await fidelity('left', 'toc-left')
await fidelity('right', 'text-right')

// frame times while turning (rAF intervals)
const watch = () => page.evaluate(() => { window.__ft = []; let last = performance.now(); const f = (n) => { window.__ft.push(n - last); last = n; if (window.__ft.length < 100000 && !window.__ftStop) requestAnimationFrame(f) }; window.__ftStop = false; requestAnimationFrame(f) })
const stopWatch = () => page.evaluate(() => { window.__ftStop = true; const t = window.__ft.slice(1).sort((a, b) => a - b); return { frames: t.length, mean: t.reduce((a, b) => a + b, 0) / t.length, p99: t[Math.floor(t.length * 0.99)], max: t[t.length - 1], over25: t.filter((x) => x > 25).length } })

// 2. keyboard turn, mid-turn shots (in slow motion: a screenshot of the 3D page takes longer than a turn)
const SLOW = 12
await page.evaluate((s) => { window.__mr.curlSlow = s }, SLOW)
await page.keyboard.press('ArrowRight')
await sleep(0.2 * 800 * SLOW); await shot('01-key-20pct')
await sleep(0.25 * 800 * SLOW); await shot('02-key-45pct')
await sleep(0.25 * 800 * SLOW); await shot('03-key-70pct')
await page.evaluate(() => { window.__mr.curlSlow = 1 })
await sleep(800); await shot('04-key-done')
console.log('paint ms (3 faces):', await page.evaluate(() => window.__mr.lastPaintMs?.toFixed(1)))
await fidelity('left', 'text-left')

// 3. drag the lower corner
const sp = await page.evaluate(() => { const r = document.querySelector('.reader .spread').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom } })
const sx = sp.r - 12, sy = sp.b - 20
await page.mouse.move(sx, sy)
await page.mouse.down()
const W = sp.r - sp.l
for (let i = 1; i <= 12; i++) { await page.mouse.move(sx - (W * 0.32 * i) / 12, sy - 90 * Math.sin((i / 12) * 1.4)); await sleep(16) }
await sleep(120); await shot('05-drag-corner')
for (let i = 1; i <= 8; i++) { await page.mouse.move(sx - W * 0.32 - (W * 0.25 * i) / 8, sy - 90 - 30 * (i / 8)); await sleep(16) }
await sleep(120); await shot('06-drag-past-spine')
await page.mouse.up()
await sleep(900); await shot('07-drag-done')

// 4. drag from mid-edge, let go early: falls back
await page.mouse.move(sp.r - 10, (sp.t + sp.b) / 2); await page.mouse.down()
for (let i = 1; i <= 6; i++) { await page.mouse.move(sp.r - 10 - 30 * i, (sp.t + sp.b) / 2 - 4 * i); await sleep(16) }
await sleep(250); await shot('08-drag-mid-edge')
await page.mouse.up(); await sleep(700); await shot('09-fell-back')

// 5. backward turn
await page.evaluate((s) => { window.__mr.curlSlow = s }, SLOW)
await page.keyboard.press('ArrowLeft')
await sleep(0.45 * 800 * SLOW); await shot('10-back-45pct')
await page.evaluate(() => { window.__mr.curlSlow = 1 })
await sleep(1200)

// 6. frame times with the reader open and still (baseline), then over five turns forward and five back
const hallFrames = () => page.evaluate(() => window.__mr.gl.info.render.frame)
const f0 = await hallFrames()
await watch(); await sleep(5000)
const idle = await stopWatch()
console.log(`reader idle: ${(1000 / idle.mean).toFixed(0)} fps mean, p99 ${idle.p99.toFixed(1)} ms, max ${idle.max.toFixed(1)} ms; hall frames drawn meanwhile: ${(await hallFrames()) - f0}`)
await watch()
for (let i = 0; i < 5; i++) { await page.keyboard.press('ArrowRight'); await sleep(950) }
for (let i = 0; i < 5; i++) { await page.keyboard.press('ArrowLeft'); await sleep(950) }
const ft = await stopWatch()
console.log(`turns: ${ft.frames} frames, ${(1000 / ft.mean).toFixed(0)} fps mean, p99 ${ft.p99.toFixed(1)} ms, max ${ft.max.toFixed(1)} ms, frames >25 ms: ${ft.over25}`)
// 7. rapid presses queue up
await page.keyboard.press('ArrowRight'); await sleep(120); await page.keyboard.press('ArrowRight'); await sleep(120); await page.keyboard.press('ArrowRight')
await sleep(2500)
console.log('position after 3 rapid turns:', await page.evaluate(() => document.querySelector('.reader__pos').textContent))
await shot('11-after-rapid')
// closing the book resumes the hall
await page.keyboard.press('Escape'); await sleep(1500)
const h0 = await hallFrames(); await sleep(2000)
console.log(`after closing: hall frames in 2 s: ${(await hallFrames()) - h0}, quality ${await page.evaluate(() => window.__mr.store.getState().quality)}`)
await shot('12-closed')
if (logs.length) console.log('console:\n  ' + logs.slice(0, 20).join('\n  '))
await browser.close()
