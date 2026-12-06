import * as THREE from 'three'
import { BOOKS, bookSize } from '../content'
import { mulberry32 } from './rand'

/**
 * One atlas of spine designs, 4096 px wide, in cells of 64 × 512 px (64 per row; rows grow with the
 * catalogue). Designs are laid out in a 128 × 1024 "drawing space" and scaled into their cell, so a
 * catalogue of ~450 titles stays around 4096 × 4608 instead of a 256 MB texture.
 * Channels (not colours):
 *   R  tooling/wear luminance multiplier for the instance colour (base ≈ 0.8)
 *   G  gold-foil mask (→ metallic, low roughness, foil colour)
 *   B  label-panel mask (→ darker or contrasting leather label)
 * Each design is drawn for a target aspect (height / thickness) so text keeps its proportions;
 * books choose the design whose aspect is closest to their own.
 */
/** First cells: one per catalogued book (rounded up); then 96 filler designs. Rows grow with the catalogue. */
export const RESERVED = Math.max(16, Math.ceil(BOOKS.length / 8) * 8)
const FILLERS = 96
export const ATLAS = { size: 4096, cw: 64, ch: 512, cols: 64, rows: Math.min(16, Math.ceil((RESERVED + FILLERS) / 64)) }
/** Drawing space of one design (scaled into its 64 × 512 cell). */
const LCW = 128, LCH = 1024
export const CELLS = ATLAS.cols * ATLAS.rows
export const designAspect = new Float32Array(CELLS)
export const catalogueCell = new Map<string, number>()

const NOUNS = ['Ledger', 'Psalter', 'Chronicle', 'Codex', 'Testament', 'Atlas', 'Annals', 'Treatise', 'Hours', 'Elegies', 'Canticles', 'Commentaries', 'Bestiary', 'Grammar', 'Histories', 'Letters', 'Sermons', 'Herbal', 'Itinerary', 'Lexicon', 'Requiem', 'Mirror', 'Concordance', 'Almanac']
const ADJ = ['Iron', 'Ashen', 'Drowned', 'Silent', 'Hollow', 'Gilded', 'Bitter', 'Northern', 'Last', 'Lesser', 'Winter', 'Salt', 'Crimson', 'Lantern', 'Sable', 'Veiled', 'Thorned', 'Seventh', 'Unquiet', 'Black']
const SYL_A = ['Vor', 'Kal', 'Ost', 'Mer', 'Ash', 'Dra', 'Hal', 'Vey', 'Tor', 'Isk', 'Bel', 'Cor', 'Fen', 'Gar', 'Lis', 'Mor', 'Ner', 'Quil', 'Ruth', 'Sev', 'Thal', 'Ulm', 'Var', 'Wyn']
const SYL_B = ['rel', 'mar', 'den', 'ith', 'ova', 'ane', 'rick', 'wen', 'ast', 'ora', 'is', 'eth', 'und', 'ay', 'ros', 'ell']
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

function fakeTitle(r: () => number) {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const name = () => pick(SYL_A) + pick(SYL_B)
  switch (Math.floor(r() * 6)) {
    case 0: return `The ${pick(NOUNS)} of ${name()}`
    case 1: return `${pick(ADJ)} ${pick(NOUNS)}`
    case 2: return `${name()}'s ${pick(NOUNS)}`
    case 3: return `A ${pick(NOUNS)} for ${name()}`
    case 4: return `The ${pick(ADJ)} ${pick(NOUNS)}`
    default: return `${name()} ${pick(ROMAN)}`
  }
}
const fakeAuthor = (r: () => number) => {
  const a = SYL_A[Math.floor(r() * SYL_A.length)] + SYL_B[Math.floor(r() * SYL_B.length)]
  return a.toUpperCase()
}

const BASE = 'rgb(204,0,0)'
const FOIL = 'rgb(0,255,0)'

function bands(ctx: CanvasRenderingContext2D, w: number, y: number, style: number, r: () => number) {
  // raised bands / tooled lines across the spine
  ctx.globalCompositeOperation = 'source-over'
  if (style === 0) {
    // raised band: darker edges, lighter top
    ctx.fillStyle = 'rgb(150,0,0)'; ctx.fillRect(0, y - 9, w, 18)
    ctx.fillStyle = 'rgb(236,0,0)'; ctx.fillRect(0, y - 6, w, 6)
  }
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = FOIL
  const n = style === 2 ? 3 : 2
  for (let i = 0; i < n; i++) ctx.fillRect(4, y - 12 + i * (24 / (n - 1 || 1)), w - 8, r() < 0.5 ? 2.5 : 1.6)
  ctx.globalCompositeOperation = 'source-over'
}

function ornament(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, kind: number) {
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = FOIL; ctx.strokeStyle = FOIL; ctx.lineWidth = 2
  ctx.beginPath()
  if (kind === 0) { // fleuron diamond
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.55, cy); ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s * 0.55, cy); ctx.closePath(); ctx.fill()
  } else if (kind === 1) { // ring + dot
    ctx.arc(cx, cy, s * 0.6, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, s * 0.18, 0, Math.PI * 2); ctx.fill()
  } else { // star
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const rr = i % 2 ? s * 0.3 : s * 0.75; ctx.lineTo(cx + Math.sin(a) * rr, cy - Math.cos(a) * rr) }
    ctx.closePath(); ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, font: string) {
  let s = size
  ctx.font = `${font} ${s}px "Cormorant Garamond", serif`
  while (ctx.measureText(text).width > maxW && s > 8) { s -= 1; ctx.font = `${font} ${s}px "Cormorant Garamond", serif` }
  return s
}

/** Draw one spine design into cell `i`, laid out for books of aspect `aspect` (height/thickness). */
function drawSpine(ctx: CanvasRenderingContext2D, i: number, aspect: number, seed: number, title?: string, author?: string) {
  const r = mulberry32(seed)
  const { cw, ch, cols } = ATLAS
  const x0 = (i % cols) * cw, y0 = Math.floor(i / cols) * ch
  designAspect[i] = aspect
  ctx.save()
  ctx.beginPath(); ctx.rect(x0, y0, cw, ch); ctx.clip()
  ctx.translate(x0, y0)
  ctx.scale(cw / LCW, ch / LCH)
  ctx.fillStyle = BASE; ctx.fillRect(0, 0, LCW, LCH)
  // Work in a "true proportion" space: W = 128 wide, H = 128 * aspect tall, squeezed into 1024.
  const H = LCW * aspect
  ctx.scale(1, LCH / H)
  const W = LCW
  const hero = !!title
  const style = Math.floor(r() * 4)
  const bandStyle = Math.floor(r() * 3)
  const hasLabel = hero ? true : r() < 0.55
  const nBands = hero ? 4 : 2 + Math.floor(r() * 4)
  // panels between bands
  const top = H * 0.07, bot = H * 0.93
  const bandYs: number[] = []
  if (style !== 3) for (let b = 0; b <= nBands; b++) bandYs.push(top + ((bot - top) * b) / nBands)
  else { bandYs.push(top, bot) }
  // label panel (B channel) in the second compartment
  const labelIdx = style === 3 ? 0 : Math.min(1, bandYs.length - 2)
  const ly0 = bandYs[labelIdx] + 14, ly1 = (style === 3 ? H * 0.62 : bandYs[labelIdx + 1]) - 14
  if (hasLabel) {
    ctx.fillStyle = 'rgb(190,0,255)'; ctx.fillRect(7, ly0, W - 14, ly1 - ly0)
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = FOIL; ctx.lineWidth = 2
    ctx.strokeRect(10, ly0 + 3, W - 20, ly1 - ly0 - 6)
    ctx.globalCompositeOperation = 'source-over'
  }
  bandYs.forEach((y) => bands(ctx, W, y, bandStyle, r))
  // ornaments in other compartments
  for (let b = 0; b < bandYs.length - 1; b++) {
    if (b === labelIdx) continue
    if (r() < (hero ? 0.9 : 0.6)) ornament(ctx, W / 2, (bandYs[b] + bandYs[b + 1]) / 2, Math.min(W * 0.28, (bandYs[b + 1] - bandYs[b]) * 0.28), Math.floor(r() * 3))
  }
  // title text in the label area
  const t = title ?? fakeTitle(r)
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = FOIL
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  const labelH = ly1 - ly0
  const vertical = style === 3 || (!hero && r() < 0.35) || (hero && aspect > 7)
  if (vertical) {
    ctx.save()
    ctx.translate(W / 2, (ly0 + ly1) / 2)
    ctx.rotate(Math.PI / 2)
    const s = fitText(ctx, t.toUpperCase(), labelH - 24, W * 0.42, '600')
    ctx.font = `600 ${s}px "Cormorant Garamond", serif`
    ctx.fillText(t.toUpperCase(), 0, 2)
    ctx.restore()
  } else {
    const words = t.toUpperCase().split(' ')
    const lines: string[] = []
    let cur = ''
    for (const w of words) { if ((cur + ' ' + w).trim().length > 9 && cur) { lines.push(cur); cur = w } else cur = (cur + ' ' + w).trim() }
    if (cur) lines.push(cur)
    const lh = Math.min(labelH / (lines.length + 0.6), W * 0.3)
    lines.forEach((ln, k) => {
      const s = fitText(ctx, ln, W - 26, lh * 0.82, '700')
      ctx.font = `700 ${s}px "Cormorant Garamond", serif`
      ctx.fillText(ln, W / 2, (ly0 + ly1) / 2 + (k - (lines.length - 1) / 2) * lh)
    })
  }
  // author / volume at the foot
  const a = author ? author.toUpperCase() : r() < 0.5 ? fakeAuthor(r) : ROMAN[Math.floor(r() * 12)]
  const footY = bandYs.length > 2 ? (bandYs[bandYs.length - 2] + bandYs[bandYs.length - 1]) / 2 : H * 0.85
  if (author || r() < 0.7) {
    if (author && aspect > 6) {
      ctx.save(); ctx.translate(W / 2, footY); ctx.rotate(Math.PI / 2)
      const s = fitText(ctx, a, (bandYs[bandYs.length - 1] - bandYs[bandYs.length - 2]) - 30, W * 0.3, '500')
      ctx.font = `500 ${s}px "Cormorant Garamond", serif`; ctx.fillText(a, 0, 0); ctx.restore()
    } else {
      const s = fitText(ctx, a, W - 22, W * 0.2, '600')
      ctx.font = `600 ${s}px "Cormorant Garamond", serif`
      ctx.fillText(a, W / 2, footY)
    }
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.restore()

  // wear: darken R toward head/tail and add scuffs (multiply only the red channel)
  ctx.save()
  ctx.beginPath(); ctx.rect(x0, y0, cw, ch); ctx.clip()
  ctx.globalCompositeOperation = 'multiply'
  const g = ctx.createLinearGradient(0, y0, 0, y0 + ch)
  g.addColorStop(0, 'rgb(150,255,255)'); g.addColorStop(0.05, 'rgb(240,255,255)')
  g.addColorStop(0.95, 'rgb(240,255,255)'); g.addColorStop(1, 'rgb(140,255,255)')
  ctx.fillStyle = g; ctx.fillRect(x0, y0, cw, ch)
  const scuffs = hero ? 30 : 10 + Math.floor(r() * 60)
  for (let s = 0; s < scuffs; s++) {
    const v = 170 + Math.floor(r() * 80)
    ctx.fillStyle = `rgb(${v},255,255)`
    ctx.globalAlpha = 0.6
    ctx.beginPath()
    const k = cw / LCW // scuff sizes are in drawing-space pixels
    ctx.ellipse(x0 + r() * cw, y0 + r() * ch, (2 + r() * 10) * k, (1 + r() * 4) * k, r() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  // edge darkening across the curved spine (outer edges catch more grime)
  ctx.globalAlpha = 1
  const gx = ctx.createLinearGradient(x0, 0, x0 + cw, 0)
  gx.addColorStop(0, 'rgb(175,255,255)'); gx.addColorStop(0.15, 'rgb(255,255,255)')
  gx.addColorStop(0.85, 'rgb(255,255,255)'); gx.addColorStop(1, 'rgb(175,255,255)')
  ctx.fillStyle = gx; ctx.fillRect(x0, y0, cw, ch)
  ctx.restore()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

let atlasTex: THREE.CanvasTexture | null = null
export let atlasCanvas: HTMLCanvasElement | null = null

export async function buildSpineAtlas(): Promise<THREE.CanvasTexture> {
  if (atlasTex) return atlasTex
  await Promise.all([
    document.fonts.load('600 40px "Cormorant Garamond"'),
    document.fonts.load('700 40px "Cormorant Garamond"'),
    document.fonts.load('500 40px "Cormorant Garamond"'),
  ])
  const c = document.createElement('canvas')
  c.width = ATLAS.size
  c.height = ATLAS.rows * ATLAS.ch
  const ctx = c.getContext('2d', { willReadFrequently: false })!
  BOOKS.forEach((b, i) => {
    const sz = bookSize(b)
    drawSpine(ctx, i, sz.h / sz.t, 1000 + i * 77, b.title, b.author)
    catalogueCell.set(b.id, i)
  })
  for (let i = BOOKS.length; i < RESERVED; i++) drawSpine(ctx, i, 6, 500 + i)
  const r = mulberry32(42)
  for (let i = RESERVED; i < CELLS; i++) {
    const aspect = 4.5 + r() * 9 // squat folios to slim novels
    drawSpine(ctx, i, aspect, i * 7919)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.NoColorSpace // data, not colour
  tex.anisotropy = 16
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.flipY = false
  atlasCanvas = c
  atlasTex = tex
  return tex
}

/** Pick a filler design whose aspect is closest to `aspect`. */
export function pickDesign(aspect: number, r: () => number) {
  let best = RESERVED, bestD = Infinity
  for (let k = 0; k < 10; k++) {
    const i = RESERVED + Math.floor(r() * (CELLS - RESERVED))
    const d = Math.abs(designAspect[i] - aspect)
    if (d < bestD) { bestD = d; best = i }
  }
  return best
}

/** Aspect values must exist before shelves are generated; they are deterministic, so precompute them. */
export function precomputeAspects() {
  const r = mulberry32(42)
  BOOKS.forEach((b, i) => { const sz = bookSize(b); designAspect[i] = sz.h / sz.t; catalogueCell.set(b.id, i) })
  for (let i = BOOKS.length; i < RESERVED; i++) designAspect[i] = 6
  for (let i = RESERVED; i < CELLS; i++) designAspect[i] = 4.5 + r() * 9
}
precomputeAspects()
