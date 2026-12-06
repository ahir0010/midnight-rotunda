/**
 * Draws a laid-out reader page (a `.page` element) into a canvas so the WebGL page curl can show it.
 *
 * Nothing is re-laid-out here: every word is drawn at the exact box the browser gave it (Range rects),
 * in the computed font of its element, so justification, hyphenation, the drop cap, letter-spacing and
 * running heads match the DOM. The paper (colour, gradients, noise, inset shadows) repeats the CSS in
 * `styles.css` (search ".page {"). Keep the two in step if either changes.
 *
 * The canvas is aligned to the device-pixel grid: its origin is the page's left/top edge rounded down
 * to a device pixel, so a texel lands on exactly one screen pixel when the page is flat.
 */

export interface RasterBox { x: number; y: number; w: number; h: number; dpr: number } // CSS px, snapped to device px

/** The page's box snapped to device pixels (the mesh that shows the canvas uses the same box). */
export function snapBox(el: Element, dpr = window.devicePixelRatio || 1): RasterBox {
  const r = el.getBoundingClientRect()
  const x0 = Math.floor(r.left * dpr), y0 = Math.floor(r.top * dpr)
  const x1 = Math.ceil(r.right * dpr - 0.01), y1 = Math.ceil(r.bottom * dpr - 0.01)
  return { x: x0 / dpr, y: y0 / dpr, w: (x1 - x0) / dpr, h: (y1 - y0) / dpr, dpr }
}

// the paper noise from styles.css, loaded once
const NOISE_SVG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.35 0 0 0 0 0.27 0 0 0 0 0.18 0 0 0 0.09 0'/%3E%3C/filter%3E%3Crect width='240' height='240' filter='url(%23n)'/%3E%3C/svg%3E"
let noise: HTMLCanvasElement | null = null
let noiseScale = 0
function noiseTile(dpr: number): HTMLCanvasElement | null {
  if (noise && noiseScale === dpr) return noise
  if (!noiseImg.complete || !noiseImg.naturalWidth) return null
  const c = document.createElement('canvas')
  c.width = c.height = Math.round(240 * dpr)
  c.getContext('2d')!.drawImage(noiseImg, 0, 0, c.width, c.height)
  noise = c; noiseScale = dpr
  return c
}
const noiseImg = new Image()
noiseImg.src = NOISE_SVG

/** CSS `inset <dx> 0 <blur> <spread> <color>` on a box of w×h, drawn with the canvas shadow (same blur semantics). */
function insetShadow(ctx: CanvasRenderingContext2D, w: number, h: number, dx: number, blur: number, spread: number, color: string, s: number) {
  const BIG = 4000
  ctx.save()
  ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip()
  ctx.shadowColor = color
  ctx.shadowBlur = blur * s // shadow parameters are in device px, unaffected by the transform
  ctx.shadowOffsetX = (dx + BIG) * s
  ctx.beginPath()
  // the hole is the box grown by -spread, moved by dx; a frame around it casts the shadow. The frame is
  // drawn BIG px to the left (off the clip) and only its shadow is offset back into view.
  const M = blur * 3 + Math.abs(dx) + 50
  ctx.rect(spread - BIG - M, spread - M, w - 2 * spread + 2 * M, h - 2 * spread + 2 * M)
  ctx.rect(spread - BIG, spread, w - 2 * spread, h - 2 * spread)
  ctx.fillStyle = '#000'
  ctx.fill('evenodd')
  ctx.restore()
}

function paper(ctx: CanvasRenderingContext2D, w: number, h: number, side: 'left' | 'right', s: number) {
  ctx.fillStyle = '#efe5cd'
  ctx.fillRect(0, 0, w, h)
  // linear-gradient(180deg, #f1e8d1, #e4d6b6)
  const lg = ctx.createLinearGradient(0, 0, 0, h)
  lg.addColorStop(0, '#f1e8d1'); lg.addColorStop(1, '#e4d6b6')
  ctx.fillStyle = lg; ctx.fillRect(0, 0, w, h)
  // radial-gradient(ellipse at 50% 40%, rgba(255,250,235,.55), transparent 70%); farthest-corner ellipse
  const cx = w * 0.5, cy = h * 0.4, rx = Math.max(cx, w - cx) * Math.SQRT2, ry = Math.max(cy, h - cy) * Math.SQRT2
  ctx.save()
  ctx.translate(cx, cy); ctx.scale(1, ry / rx)
  const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
  rg.addColorStop(0, 'rgba(255,250,235,0.55)'); rg.addColorStop(0.7, 'rgba(255,250,235,0)')
  ctx.fillStyle = rg; ctx.fillRect(-rx, -rx, 2 * rx, 2 * rx)
  ctx.restore()
  const tile = noiseTile(s)
  if (tile) {
    ctx.save()
    ctx.scale(1 / s, 1 / s) // pattern in device px
    ctx.fillStyle = ctx.createPattern(tile, 'repeat')!
    ctx.fillRect(0, 0, w * s, h * s)
    ctx.restore()
  }
  // .page--left / .page--right box shadows
  const k = side === 'left' ? -1 : 1
  insetShadow(ctx, w, h, 40 * k, 50, -30, 'rgba(60, 40, 20, 0.45)', s)
  ctx.fillStyle = 'rgba(0,0,0,0.05)'
  ctx.fillRect(side === 'left' ? 0 : w - 3, 0, 3, h)
}

function roundRectPath(ctx: CanvasRenderingContext2D, w: number, h: number, side: 'left' | 'right') {
  const r = 4
  ctx.beginPath()
  if (side === 'left') ctx.roundRect(0, 0, w, h, [r, 0, 0, r])
  else ctx.roundRect(0, 0, w, h, [0, r, r, 0])
}

const fontOf = (cs: CSSStyleDeclaration) => `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
const caseOf = (t: string, cs: CSSStyleDeclaration) =>
  cs.textTransform === 'uppercase' ? t.toUpperCase() : cs.textTransform === 'lowercase' ? t.toLowerCase() : t
const hit = (r: DOMRect, c: DOMRect) => r.width > 0 && r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom

/**
 * Paint `page` into `canvas` (resized as needed). Returns the snapped box the canvas covers.
 * Cost: about 3–8 ms for a full text page on a laptop.
 */
export function rasterizePage(page: HTMLElement, canvas: HTMLCanvasElement, side: 'left' | 'right', gutter?: HTMLElement | null): RasterBox {
  const box = snapBox(page)
  const s = box.dpr
  const cw = Math.round(box.w * s), ch = Math.round(box.h * s)
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
  // not opaque: an opaque canvas gets LCD (coloured) text anti-aliasing, which smears when the page bends
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#efe5cd'
  ctx.fillRect(0, 0, cw, ch)
  ctx.setTransform(s, 0, 0, s, 0, 0)
  ctx.save()
  roundRectPath(ctx, box.w, box.h, side)
  ctx.clip()
  paper(ctx, box.w, box.h, side, s)
  // from here on, draw in viewport CSS px
  ctx.translate(-box.x, -box.y)
  const pageRect = page.getBoundingClientRect()
  const clipOf = new Map<Element, DOMRect>()
  const clipFor = (el: Element): DOMRect => {
    const hit = clipOf.get(el)
    if (hit) return hit
    let r = pageRect
    for (let e: Element | null = el; e && e !== page; e = e.parentElement) {
      if (getComputedStyle(e).overflow === 'hidden') { r = e.getBoundingClientRect(); break }
    }
    clipOf.set(el, r)
    return r
  }

  // backgrounds of ornaments (the title rule and the patch behind its star), and the spread's gutter line
  // where it crosses this page (the stage spread has none; the live one is in the same place)
  const bgs = Array.from(page.querySelectorAll<HTMLElement>('.rule, .rule span'))
  if (gutter) bgs.unshift(gutter)
  for (const el of bgs) {
    const cs = getComputedStyle(el)
    if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent') continue
    const r = el.getBoundingClientRect()
    ctx.fillStyle = cs.backgroundColor
    ctx.fillRect(r.left, r.top, r.width, r.height)
  }

  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  const range = document.createRange()
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT)
  const dropDone = new Set<Element>()
  let lastFont = '', lastLs = ''
  const setFont = (cs: CSSStyleDeclaration) => {
    const f = fontOf(cs)
    if (f !== lastFont) { ctx.font = f; lastFont = f }
    const ls = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing
    if (ls !== lastLs) { ctx.letterSpacing = ls; lastLs = ls }
    ctx.fillStyle = cs.color
  }
  // draw `str` whose glyphs occupy the line box `r` (content area: ascent above the baseline)
  const put = (str: string, r: DOMRect) => {
    const m = ctx.measureText(str)
    // Chrome puts text baselines on whole device pixels; x stays fractional
    ctx.fillText(str, r.left, Math.round((r.top + m.fontBoundingBoxAscent) * s) / s)
  }

  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const data = n.data
    if (!data.trim()) continue
    const el = n.parentElement!
    const clip = clipFor(el)
    range.selectNodeContents(n)
    const lines = Array.from(range.getClientRects())
    if (!lines.some((r) => hit(r, clip))) continue
    const cs = getComputedStyle(el)
    ctx.save()
    ctx.beginPath(); ctx.rect(clip.left, clip.top, clip.width, clip.height); ctx.clip()

    let start = 0
    // drop cap: ::first-letter of the first text in a .dropcap paragraph (with any punctuation around it)
    const para = el.closest('.dropcap')
    if (para && !dropDone.has(para)) {
      dropDone.add(para)
      const m = /^\s*\p{P}*[\p{L}\p{N}]\p{P}*/u.exec(data)
      if (m) {
        const fl = getComputedStyle(para, '::first-letter')
        range.setStart(n, m[0].length - m[0].trimStart().length); range.setEnd(n, m[0].length)
        const r = range.getBoundingClientRect()
        if (hit(r, clip)) { setFont(fl); put(caseOf(m[0].trim(), fl), r) }
        start = m[0].length
      }
    }
    setFont(cs)
    const re = /\S+/g
    re.lastIndex = start
    for (let w = re.exec(data); w; w = re.exec(data)) {
      const a = w.index, b = a + w[0].length
      range.setStart(n, a); range.setEnd(n, b)
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0)
      if (!rects.length || !rects.some((r) => hit(r, clip))) continue
      if (rects.length === 1) { put(caseOf(w[0], cs), rects[0]); continue }
      // a word broken across lines (hyphenation): split it where the line changes
      let segStart = a, segTop = NaN
      const flush = (end: number, last: boolean) => {
        range.setStart(n, segStart); range.setEnd(n, end)
        const rs = Array.from(range.getClientRects()).filter((q) => q.width > 0)
        const r = rs.find((q) => Math.abs(q.top - segTop) <= 2) ?? rs[0]
        let t = caseOf(data.slice(segStart, end), cs)
        if (!last && !/[-‐—–]$/.test(t)) t += '-'
        if (r && hit(r, clip)) put(t, r)
      }
      for (let i = a; i < b; i++) {
        range.setStart(n, i); range.setEnd(n, i + 1)
        // the character just after a soft break reports the previous line; its last non-empty rect is right
        const cr = Array.from(range.getClientRects()).filter((q) => q.width > 0)
        const r = cr[cr.length - 1] ?? range.getBoundingClientRect()
        if (Number.isNaN(segTop)) segTop = r.top
        else if (Math.abs(r.top - segTop) > 2) { flush(i, false); segStart = i; segTop = r.top }
      }
      flush(b, true)
    }
    ctx.restore()
    lastFont = lastLs = '' // restore() put the context font back
  }
  range.detach()
  ctx.restore()
  return box
}
