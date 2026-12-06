// Screenshots of both featured cases and an index card, plus a count of shelved catalogue books.
// Usage: npm run dev (other terminal), then node scripts/case-shots.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync('shots/cases', { recursive: true })
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage()
const logs = []
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(m.text()) })
page.on('pageerror', (e) => logs.push('pageerror ' + e.message))
await page.goto(process.env.URL || 'http://localhost:5173/')
await page.waitForSelector('.loader--done', { timeout: 240000 })
await sleep(5000)
console.log('shelved catalogue books:', await page.evaluate(() => window.__mr.registry.size), 'of', await page.evaluate(async () => (await import('/src/content/index.ts')).BOOKS.length))
for (const id of ['fantasy', 'sci-fi']) {
  await page.evaluate((s) => window.__mr.jump(window.__mr.stops.find((x) => x.id === s).scroll), id)
  await sleep(4500)
  await page.screenshot({ path: `shots/cases/${id}.png` })
}
// wide view of the sci-fi case
await page.evaluate(() => { const s = window.__mr.stops.find((x) => x.id === 'sci-fi'); void s })
// take down a real (not yet summarised) book and show its index card
const ids = await page.evaluate(() => [...window.__mr.registry.keys()])
const target = process.env.BOOK || ids.find((i) => i === 'dune') || ids[0]
let pt
for (let i = 0; i < 3; i++) { pt = await page.evaluate((x) => window.__mr.bookScreen(x), target); await page.mouse.move(pt.x, pt.y); await sleep(700) }
await page.mouse.click(pt.x, pt.y)
await sleep(3000)
await page.screenshot({ path: 'shots/cases/index-card.png' })
console.log('took down', target, '->', await page.evaluate(() => window.__mr.store.getState().pullPhase), '| button:', await page.evaluate(() => document.querySelector('.index-card.is-visible .btn--solid')?.textContent))
if (logs.length) console.log('console:', [...new Set(logs)].filter((l) => !/toNonIndexed|THREE.Clock|X3595/.test(l)).slice(0, 10))
await b.close()
