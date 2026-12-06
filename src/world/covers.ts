import * as THREE from 'three'
import type { Book } from '../content'
import type { GenreId } from './layout'
import { mulberry32 } from './rand'
import { asset } from '../url'

/**
 * Cover art drawn in code: leather/cloth ground, blind- and gold-tooled borders, a genre sigil,
 * and the title in Cormorant Garamond. Three textures per cover:
 *  map   (sRGB albedo)
 *  orm   (R: AO, G: roughness, B: metalness) – foil is metallic and glossy
 *  normal (from a height field: tooling is debossed, grain from the leather/cloth texture)
 */
const W = 1024, H = 1536
const hexRGB = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] }

function sigil(ctx: CanvasRenderingContext2D, g: GenreId, cx: number, cy: number, s: number) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.lineWidth = s * 0.035
  if (g === 'fantasy') {
    // a dragon's wing over a sword
    ctx.beginPath(); ctx.moveTo(0, -s * 0.62); ctx.lineTo(0, s * 0.62); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(-s * 0.2, s * 0.32); ctx.lineTo(s * 0.2, s * 0.32); ctx.stroke()
    ctx.beginPath(); ctx.arc(0, s * 0.66, s * 0.045, 0, Math.PI * 2); ctx.fill()
    for (const dir of [-1, 1]) {
      ctx.save(); ctx.scale(dir, 1)
      ctx.beginPath()
      ctx.moveTo(s * 0.05, -s * 0.3)
      ctx.quadraticCurveTo(s * 0.4, -s * 0.62, s * 0.78, -s * 0.5)
      for (let k = 0; k < 4; k++) {
        const x0 = s * (0.78 - k * 0.16), y0 = -s * (0.5 - k * 0.12)
        ctx.quadraticCurveTo(x0 - s * 0.03, y0 + s * 0.22, x0 - s * 0.16, y0 + s * 0.14)
      }
      ctx.quadraticCurveTo(s * 0.2, s * 0.05, s * 0.05, -s * 0.1)
      ctx.closePath(); ctx.fill()
      ctx.restore()
    }
  } else {
    // a ringed planet among stars
    ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2); ctx.fill()
    ctx.save()
    ctx.rotate(-0.38)
    ctx.lineWidth = s * 0.045
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.62, s * 0.16, 0, Math.PI * 0.05, Math.PI * 0.95, true); ctx.stroke()
    ctx.restore()
    for (const [x, y, r] of [[-0.55, -0.5, 0.05], [0.5, -0.58, 0.035], [0.62, 0.42, 0.045], [-0.42, 0.55, 0.03], [0.1, -0.68, 0.025]]) {
      ctx.beginPath()
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, rr = (k % 2 ? 0.35 : 1) * r * s; ctx.lineTo(x * s + Math.cos(a) * rr, y * s + Math.sin(a) * rr) }
      ctx.closePath(); ctx.fill()
    }
  }
  ctx.restore()
}

function corner(ctx: CanvasRenderingContext2D, x: number, y: number, sx: number, sy: number) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy)
  ctx.beginPath()
  ctx.moveTo(0, 0); ctx.bezierCurveTo(60, 0, 80, 20, 70, 50); ctx.bezierCurveTo(60, 30, 30, 20, 0, 28); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(0, 60, 20, 80, 50, 70); ctx.bezierCurveTo(30, 60, 20, 30, 28, 0); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.arc(24, 24, 9, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const words = text.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w } else cur = t
  }
  if (cur) lines.push(cur)
  return lines
}

/** Draws the foil/tooling layout as a mask: white = foil, mid-grey = blind tooling. */
function drawTooling(ctx: CanvasRenderingContext2D, b: Book, foil: string, blind: string) {
  ctx.fillStyle = foil; ctx.strokeStyle = foil
  // triple-rule frame: gold, blind, gold
  ctx.lineWidth = 7; ctx.strokeRect(58, 58, W - 116, H - 116)
  ctx.strokeStyle = blind; ctx.lineWidth = 4; ctx.strokeRect(82, 82, W - 164, H - 164)
  ctx.strokeStyle = foil; ctx.lineWidth = 3; ctx.strokeRect(100, 100, W - 200, H - 200)
  // dotted roll inside
  for (let x = 120; x < W - 120; x += 22) { ctx.beginPath(); ctx.arc(x, 118, 3, 0, Math.PI * 2); ctx.arc(x, H - 118, 3, 0, Math.PI * 2); ctx.fill() }
  for (let y = 140; y < H - 120; y += 22) { ctx.beginPath(); ctx.arc(118, y, 3, 0, Math.PI * 2); ctx.arc(W - 118, y, 3, 0, Math.PI * 2); ctx.fill() }
  corner(ctx, 134, 134, 1, 1); corner(ctx, W - 134, 134, -1, 1); corner(ctx, 134, H - 134, 1, -1); corner(ctx, W - 134, H - 134, -1, -1)
  // title
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
  ctx.font = '600 104px "Cormorant Garamond", serif'
  const lines = wrapLines(ctx, b.title.toUpperCase(), W - 300)
  const lh = 112
  const ty = 330 - ((lines.length - 1) * lh) / 2
  lines.forEach((l, i) => ctx.fillText(l, W / 2, ty + i * lh))
  // rule with lozenge
  const ry = ty + (lines.length - 1) * lh + 60
  ctx.fillRect(W / 2 - 180, ry, 140, 3); ctx.fillRect(W / 2 + 40, ry, 140, 3)
  ctx.beginPath(); ctx.moveTo(W / 2, ry - 14); ctx.lineTo(W / 2 + 14, ry + 1.5); ctx.lineTo(W / 2, ry + 17); ctx.lineTo(W / 2 - 14, ry + 1.5); ctx.closePath(); ctx.fill()
  // sigil in a double ring
  const sy = 860
  ctx.strokeStyle = blind; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(W / 2, sy, 250, 0, Math.PI * 2); ctx.stroke()
  ctx.strokeStyle = foil; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(W / 2, sy, 232, 0, Math.PI * 2); ctx.stroke()
  sigil(ctx, b.genre, W / 2, sy, 330)
  // author
  ctx.font = '500 54px "Cormorant Garamond", serif'
  ctx.fillText(b.author.toUpperCase().split('').join(' '), W / 2, H - 210)
}

export interface CoverSet { map: THREE.CanvasTexture; orm: THREE.CanvasTexture; bump: THREE.CanvasTexture; inner: THREE.CanvasTexture; titlePage: THREE.CanvasTexture }
/**
 * Covers are built on demand (hover / pull) and only the most recent few are kept. Each one is five
 * large canvases, and Chrome keeps canvases in GPU memory, so caching all of them would exhaust VRAM.
 */
const cache = new Map<string, CoverSet>()
const KEEP = 4
function remember(id: string, set: CoverSet) {
  cache.delete(id)
  cache.set(id, set)
  while (cache.size > KEEP) {
    const [oldId, old] = cache.entries().next().value as [string, CoverSet]
    cache.delete(oldId)
    for (const t of [old.map, old.orm, old.bump, old.inner, old.titlePage]) t.dispose()
    releaseCanvases(old)
  }
}
/** Once a cover's textures are on the GPU, release the canvases' own (GPU-backed) memory. */
export function releaseCanvases(set: CoverSet) {
  for (const t of [set.map, set.orm, set.bump, set.inner, set.titlePage]) {
    const c = t.image as HTMLCanvasElement
    if (c && c.width > 1) { c.width = 1; c.height = 1 }
  }
}

const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c }
/**
 * The leather (or cloth) grain, tiled once at full cover size per scale and kept: blending a ready
 * image is ~4x cheaper on the GPU than filling with a repeating pattern, which matters on hover.
 * Two canvases at most (leather and cloth scales), so this cache stays small.
 */
const grainTiles = new Map<string, HTMLCanvasElement>()
function grainTile(img: CanvasImageSource | undefined, scale: number) {
  if (!img) return null
  const key = String(scale)
  let c = grainTiles.get(key)
  if (!c) {
    c = canvas()
    const x = c.getContext('2d')!
    const pat = x.createPattern(img, 'repeat')!
    pat.setTransform(new DOMMatrix().scale(scale, scale))
    x.fillStyle = pat; x.fillRect(0, 0, W, H)
    grainTiles.set(key, c)
  }
  return c
}

/**
 * Cover maps built only with canvas drawing operations (GPU-accelerated in Chrome): no per-pixel
 * JavaScript. Building one cover is about 50 ms of JS plus 50 ms of GPU work, so `prepareCoverInSteps`
 * spreads it over several frames (one canvas per frame) and hovering never stalls the page.
 *   map  – leather/cloth colour with grain, blind tooling, gold foil, edge wear
 *   orm  – R: AO, G: roughness, B: metalness (foil is metallic and glossy)
 *   bump – grain plus debossed tooling, used as a bump map
 */
export function makeCover(b: Book, grainSrc?: HTMLImageElement | ImageBitmap): CoverSet {
  const hit = cache.get(b.id)
  if (hit) { remember(b.id, hit); return hit }
  // finish a build already under way, or do the whole thing now
  const gen = pending.get(b.id) ?? coverSteps(b, grainSrc)
  pending.delete(b.id)
  for (;;) { const s = gen.next(); if (s.done) return s.value }
}

/** Set by the 3D scene so finished covers can be uploaded to the GPU ahead of time. */
let renderer: THREE.WebGLRenderer | null = null
export function setCoverRenderer(gl: THREE.WebGLRenderer) { renderer = gl }
/** Upload a finished cover's textures one per frame (a 1024×1536 texture with mipmaps is a few ms each). */
function uploadInSteps(set: CoverSet) {
  const list = [set.map, set.orm, set.bump, set.inner, set.titlePage]
  const next = () => {
    const t = list.shift()
    if (!t || !renderer) return
    renderer.initTexture(t)
    requestAnimationFrame(() => setTimeout(next, 0))
  }
  requestAnimationFrame(() => setTimeout(next, 0))
}
const pending = new Map<string, Generator<void, CoverSet>>()
/** Build a cover a step per frame (after each frame is drawn), so it is ready before it is needed. */
export function prepareCoverInSteps(b: Book, grainSrc?: HTMLImageElement | ImageBitmap) {
  if (cache.has(b.id) || pending.has(b.id)) return
  // one build at a time: a newer request (the book now under the pointer) replaces an unfinished one,
  // whose step loop then stops (makeCover still builds any book synchronously if it is taken down)
  pending.clear()
  const gen = coverSteps(b, grainSrc)
  pending.set(b.id, gen)
  const step = () => {
    if (pending.get(b.id) !== gen) return // finished synchronously by makeCover meanwhile
    const s = gen.next()
    if (s.done) { pending.delete(b.id); uploadInSteps(s.value); return }
    requestAnimationFrame(() => setTimeout(step, 0)) // run right after the next frame
  }
  requestAnimationFrame(() => setTimeout(step, 0))
}

export function* coverSteps(b: Book, grainSrc?: HTMLImageElement | ImageBitmap): Generator<void, CoverSet> {
  const r = mulberry32(b.id.length * 991 + b.title.charCodeAt(0))
  const cloth = b.cover.material === 'cloth'
  const gScale = cloth ? 0.55 : 0.4
  const [br, bg, bb] = hexRGB(b.cover.color).map((v) => Math.round(Math.min(255, v * 255 * 1.25)))
  const foil = b.cover.foil

  // --- albedo
  const albedo = canvas(); const ax = albedo.getContext('2d')!
  ax.fillStyle = `rgb(${br},${bg},${bb})`; ax.fillRect(0, 0, W, H)
  const pat = grainTile(grainSrc, gScale)
  if (pat) {
    // grain: the leather photo's light/dark variation, laid over the dye colour
    ax.globalCompositeOperation = 'soft-light'; ax.globalAlpha = cloth ? 0.55 : 0.85
    ax.drawImage(pat, 0, 0)
    ax.globalAlpha = 1
  }
  yield
  // wear: darker, rubbed edges and a few soft blotches
  // (all soft, so drawn at quarter resolution and scaled up: full-size gradients cost ~120 ms of GPU)
  const q = 4
  const wear = document.createElement('canvas'); wear.width = W / q; wear.height = H / q
  const wx = wear.getContext('2d')!
  wx.scale(1 / q, 1 / q)
  const edge = wx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72)
  edge.addColorStop(0, '#ffffff'); edge.addColorStop(1, '#8a8076')
  wx.fillStyle = edge; wx.fillRect(0, 0, W, H)
  wx.globalCompositeOperation = 'multiply'
  for (let i = 0; i < 14; i++) {
    const x = r() * W, y = r() * H, rad = 60 + r() * 220
    const g = wx.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, `rgba(150,140,130,${0.15 + r() * 0.2})`); g.addColorStop(1, 'rgba(255,255,255,0)')
    wx.fillStyle = g; wx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  ax.globalCompositeOperation = 'multiply'
  ax.drawImage(wear, 0, 0, W, H)
  wear.width = wear.height = 1
  yield
  // blind tooling (pressed, darker) then gold foil, with a faint grain through the foil
  ax.globalCompositeOperation = 'multiply'
  drawTooling(ax, b, '#ffffff', '#6d625a')
  ax.globalCompositeOperation = 'source-over'
  yield
  const foilCanvas = canvas(); const fx = foilCanvas.getContext('2d')!
  const fg = fx.createLinearGradient(0, 0, W, H)
  fg.addColorStop(0, foil); fg.addColorStop(0.5, '#f3dc9a'); fg.addColorStop(1, foil)
  drawTooling(fx, b, '#000', 'rgba(0,0,0,0)')
  fx.globalCompositeOperation = 'source-in'; fx.fillStyle = fg; fx.fillRect(0, 0, W, H)
  if (pat) { fx.globalCompositeOperation = 'soft-light'; fx.globalAlpha = 0.35; fx.drawImage(pat, 0, 0); fx.globalAlpha = 1 }
  ax.drawImage(foilCanvas, 0, 0)
  foilCanvas.width = foilCanvas.height = 1
  yield

  // --- ORM: AO 1, roughness by material, foil glossy + metallic
  const orm = canvas(); const ox = orm.getContext('2d')!
  ox.fillStyle = `rgb(255,${cloth ? 215 : 150},0)`; ox.fillRect(0, 0, W, H)
  if (pat) { ox.globalCompositeOperation = 'soft-light'; ox.globalAlpha = 0.5; ox.drawImage(pat, 0, 0); ox.globalAlpha = 1; ox.globalCompositeOperation = 'source-over' }
  drawTooling(ox, b, 'rgb(255,80,255)', 'rgb(225,170,0)')

  yield
  // --- bump: grain, debossed tooling
  const bump = canvas(); const bx = bump.getContext('2d')!
  bx.fillStyle = '#9a9a9a'; bx.fillRect(0, 0, W, H)
  if (pat) { bx.globalCompositeOperation = 'luminosity'; bx.globalAlpha = cloth ? 0.5 : 0.8; bx.drawImage(pat, 0, 0); bx.globalAlpha = 1; bx.globalCompositeOperation = 'source-over' }
  // Tooling is drawn sharp on its own layer, then blurred onto the bump map in a single pass.
  // (Drawing every tooling stroke through ctx.filter cost ~1.7 s of GPU time and froze the page on hover.)
  const tool = canvas(); const tx = tool.getContext('2d')!
  drawTooling(tx, b, '#303030', '#505050')
  bx.filter = 'blur(1.2px)'
  bx.drawImage(tool, 0, 0)
  bx.filter = 'none'
  tool.width = tool.height = 1
  yield

  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.anisotropy = 16
    return t
  }
  const inner = marbled(b, r)
  yield
  const title = titlePage(b)
  const set: CoverSet = { map: tex(albedo, true), orm: tex(orm, false), bump: tex(bump, false), inner: tex(inner, true), titlePage: tex(title, true) }
  remember(b.id, set)
  return set
}

/** Marbled endpaper. */
function marbled(b: Book, r: () => number) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 768
  const x = c.getContext('2d')!
  const base = new THREE.Color(b.cover.color)
  x.fillStyle = `#${base.clone().offsetHSL(0, -0.1, 0.25).getHexString(THREE.LinearSRGBColorSpace)}`; x.fillRect(0, 0, 512, 768)
  const cols = ['#e7dcc4', `#${new THREE.Color(b.cover.foil).getHexString()}`, `#${base.clone().offsetHSL(0.05, 0, 0.1).getHexString(THREE.LinearSRGBColorSpace)}`, '#2b2622']
  for (let i = 0; i < 900; i++) {
    x.fillStyle = cols[Math.floor(r() * cols.length)]
    x.globalAlpha = 0.5
    const px = r() * 512, py = r() * 768, rad = 6 + r() * 28
    x.beginPath()
    for (let a = 0; a <= 24; a++) {
      const t = (a / 24) * Math.PI * 2
      const wob = rad * (1 + 0.35 * Math.sin(t * 3 + px))
      const xx = px + Math.cos(t) * wob + Math.sin(py * 0.05 + t) * 12
      const yy = py + Math.sin(t) * wob * 0.6
      if (a === 0) x.moveTo(xx, yy); else x.lineTo(xx, yy)
    }
    x.fill()
  }
  x.globalAlpha = 1
  return c
}

function titlePage(b: Book) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1536
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(512, 700, 100, 512, 768, 1000)
  g.addColorStop(0, '#efe4cc'); g.addColorStop(1, '#d9c8a6')
  x.fillStyle = g; x.fillRect(0, 0, 1024, 1536)
  x.fillStyle = '#2a1f17'; x.textAlign = 'center'
  x.font = '600 84px "Cormorant Garamond", serif'
  wrapLines(x, b.title, 760).forEach((l, i) => x.fillText(l, 512, 520 + i * 96))
  x.font = 'italic 44px "Cormorant Garamond", serif'
  x.fillText('a novel', 512, 760)
  x.font = '500 48px "Cormorant Garamond", serif'
  x.fillText(b.author.toUpperCase(), 512, 1180)
  x.fillStyle = '#7a1f17'; x.fillRect(412, 820, 200, 2)
  return c
}

let _leather: HTMLImageElement | undefined
/** The leather grain photo every cover is made from (loaded once). */
export function leatherImage() {
  if (!_leather) { _leather = new Image(); _leather.src = asset('assets/textures/brown_leather/diff.jpg') }
  return _leather
}

/**
 * Build one sample cover behind the loading screen and make Chrome actually draw it. The first time
 * a canvas uses a blend mode, gradient or filter, Chrome compiles a GPU pipeline for it (~140 ms on
 * the GPU thread), which stalled the first hover of the session. This pays that once, up front.
 */
export async function warmCoverPipelines(sample: Book): Promise<CoverSet> {
  const img = leatherImage()
  try { await img.decode() } catch { /* no grain: the pipelines are still mostly warmed */ }
  const grain = img.naturalWidth ? img : undefined
  grainTile(grain, 0.4)
  grainTile(grain, 0.55)
  const gen = coverSteps({ ...sample, id: '__warm' }, grain)
  let s = gen.next()
  while (!s.done) s = gen.next()
  const set = s.value
  cache.delete('__warm')
  for (const t of [set.map, set.orm, set.bump, set.inner, set.titlePage]) {
    ;(t.image as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 1, 1) // forces the raster now
  }
  return set // the caller draws it once in 3D too (see makeWarmBook), then calls disposeCover
}

/** Free a cover that isn't in the cache (the warm-up sample). */
export function disposeCover(set: CoverSet) {
  for (const t of [set.map, set.orm, set.bump, set.inner, set.titlePage]) t.dispose()
  releaseCanvases(set)
}
