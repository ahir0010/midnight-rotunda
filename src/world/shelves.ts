import * as THREE from 'three'
import { BOOKS, bookSize, type Book } from '../content'
import { mulberry32, gauss } from './rand'
import { catalogueCell, pickDesign } from './spineAtlas'
import {
  ROTUNDA, WING, WINGS, WING_END, ARCH_ANGLES, featuredFaceR, radial, type GenreId,
} from './layout'

/**
 * The library keeps old tome-sized books, about 1.5x taller and 1.9x thicker than modern hardbacks,
 * so far fewer of them fill a shelf (see ROW_PITCH for the matching shelf spacing).
 */
const TOME_H = 1.5, TOME_T = 1.9
/** Shelf spacing (m) for tome-height books. */
const ROW_PITCH = 0.56

/** Growable typed buffers for one instanced batch of books. */
export class BookBatch {
  count = 0
  matrices: Float32Array
  colors: Float32Array
  design: Float32Array
  misc: Float32Array // x: baked AO, y: material (0 leather, 1 cloth), z: random seed, w: foil tint index
  bookIds: (string | null)[] = []
  /** Per instance: shelf-row frame for interaction (centre in world, outward normal). */
  centers: Float32Array
  constructor(public capacity: number) {
    this.matrices = new Float32Array(capacity * 16)
    this.colors = new Float32Array(capacity * 3)
    this.design = new Float32Array(capacity)
    this.misc = new Float32Array(capacity * 4)
    this.centers = new Float32Array(capacity * 3)
  }
  private grow() {
    const c = this.capacity * 2
    const g = <T extends Float32Array>(a: T, k: number) => { const n = new Float32Array(c * k); n.set(a); return n as T }
    this.matrices = g(this.matrices, 16); this.colors = g(this.colors, 3); this.design = g(this.design, 1)
    this.misc = g(this.misc, 4); this.centers = g(this.centers, 3); this.capacity = c
  }
  push(m: THREE.Matrix4, color: THREE.Color, design: number, ao: number, material: number, seed: number, bookId: string | null) {
    if (this.count >= this.capacity) this.grow()
    const i = this.count++
    m.toArray(this.matrices, i * 16)
    color.toArray(this.colors, i * 3)
    this.design[i] = design
    this.misc.set([ao, material, seed, 0], i * 4)
    this.centers.set([m.elements[12], m.elements[13], m.elements[14]], i * 3)
    this.bookIds[i] = bookId
  }
}

/** Instanced boxes for carcasses: boards, sides, backs, plinths, cornices. */
export class BoxBatch {
  list: THREE.Matrix4[] = []
  add(center: THREE.Vector3, quat: THREE.Quaternion, size: THREE.Vector3) {
    this.list.push(new THREE.Matrix4().compose(center, quat, size))
  }
}

// ----- palettes -----
const BASE_PALETTE = ['#5a1a14', '#3b1410', '#6e2a1a', '#1f3326', '#24402f', '#162238', '#1e2b45', '#4a3220', '#5c4126', '#2a1d14', '#121212', '#7a5a2e', '#8a6a3a', '#3d2b3a', '#40421f', '#6b5a44', '#2e3a3d', '#8c7a5c', '#4f1f2b', '#2b2b26', '#a58f68']
const WING_TINT: Record<GenreId, string[]> = {
  'fantasy': ['#7a2a18', '#5a1f12', '#3c0f16', '#4a1a1f', '#2c3a22', '#3a2418'],
  'sci-fi': ['#12303d', '#1d2a4a', '#24304a', '#2a4450', '#16252a', '#2a2440'],
}

function bookColor(r: () => number, wing?: GenreId, setColor?: THREE.Color) {
  if (setColor) return setColor.clone().offsetHSL(gauss(r) * 0.005, gauss(r) * 0.02, gauss(r) * 0.015)
  const pal = wing && r() < 0.35 ? WING_TINT[wing] : BASE_PALETTE
  const c = new THREE.Color(pal[Math.floor(r() * pal.length)])
  return c.offsetHSL(gauss(r) * 0.015, gauss(r) * 0.06, gauss(r) * 0.04)
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3()
const Z = new THREE.Vector3(0, 0, 1)
const Y = new THREE.Vector3(0, 1, 0)

export interface RowFrame {
  origin: THREE.Vector3 // left end, top of board, front edge
  right: THREE.Vector3
  out: THREE.Vector3 // toward the viewer
  quat: THREE.Quaternion // local x=right, y=up, z=out
  length: number
  clearance: number
  depth: number
}

/** Fill one shelf row with books. `fixed` places catalogued books at given offsets along the row. */
export function fillRow(batch: BookBatch, row: RowFrame, seed: number, wing?: GenreId, fixed?: { offset: number; book: Book }[], hero = false) {
  const r = mulberry32(seed)
  let x = 0.006 + r() * 0.02
  // about a third of ordinary rows stop short, the way real shelves are never quite full
  const len = hero ? row.length : r() < 0.35 ? row.length * (0.55 + r() * 0.4) : row.length
  const maxH = row.clearance - 0.012
  let leanNext = 0
  let setLeft = 0
  let setColor: THREE.Color | undefined
  let setH = 0, setT = 0, setD = 0, setDesign = 0, setMat = 0
  const fixedQ = [...(fixed ?? [])].sort((a, b) => a.offset - b.offset)
  const place = (t: number, h: number, d: number, lean: number, color: THREE.Color, design: number, mat: number, bookId: string | null, recess: number) => {
    // pivot at bottom corner on the side we lean toward
    const leanL = lean > 0 // tip toward -x (left)
    // Tipped left (lean > 0) into a gap: it rests on its bottom-left edge, top reaching back over the gap.
    const a = leanL ? lean : 0
    const w = t * Math.cos(a)
    const cx = x + (t / 2) * Math.cos(a) - (h / 2) * Math.sin(a)
    const cy = (t / 2) * Math.sin(a) + (h / 2) * Math.cos(a)
    lean = a
    const cz = -(d / 2) - recess
    _p.copy(row.origin).addScaledVector(row.right, cx).addScaledVector(Y, cy).addScaledVector(row.out, cz)
    _q2.setFromAxisAngle(Z, lean)
    _q.copy(row.quat).multiply(_q2)
    _s.set(t, h, d)
    _m.compose(_p, _q, _s)
    const ao = THREE.MathUtils.clamp(1 - recess * 9 - Math.max(0, h - maxH * 0.9) * 2, 0.45, 1)
    batch.push(_m, color, design, ao, mat, r(), bookId)
    x += w
  }
  // featured cases hold catalogued books only, each at its planned offset (a tiny recess varies the line)
  if (hero) {
    for (const { offset, book } of fixedQ) {
      const sz = bookSize(book)
      x = offset
      if (x + sz.t > row.length) break
      place(sz.t, Math.min(sz.h, maxH), sz.w, 0, new THREE.Color(book.cover.color), catalogueCell.get(book.id)!, book.cover.material === 'cloth' ? 1 : 0, book.id, r() * 0.006)
    }
    return
  }
  while (x < len - 0.015) {
    // catalogued book due here?
    if (fixedQ.length && x >= fixedQ[0].offset - 0.002) {
      const { book } = fixedQ.shift()!
      const sz = bookSize(book)
      if (x + sz.t > len) break
      place(sz.t, Math.min(sz.h, maxH), sz.w, 0, new THREE.Color(book.cover.color), catalogueCell.get(book.id)!, book.cover.material === 'cloth' ? 1 : 0, book.id, 0)
      x += 0.0015
      continue
    }
    const nextFixed = fixedQ.length ? fixedQ[0].offset : Infinity
    // occasional gap (with a leaning neighbour when it is narrow)
    if (!hero && r() < 0.05 && x < len - 0.3 && nextFixed - x > 0.3) {
      const gap = 0.05 + r() * 0.22
      x += gap
      // a narrow gap lets the next book lean into it; a wide one is just space
      leanNext = gap < 0.16 ? Math.min(Math.asin(Math.min(gap / (0.26 * TOME_H), 0.9)), 0.32) * (0.7 + r() * 0.3) : 0
      continue
    }
    // occasional horizontal stack (2–4 books lying flat)
    if (!hero && r() < 0.012 && len - x > 0.45 && nextFixed - x > 0.45) {
      const n = 2 + Math.floor(r() * 3)
      const L = (0.2 + r() * 0.08) * TOME_H
      let y = 0
      for (let k = 0; k < n; k++) {
        const t = (0.025 + r() * 0.035) * TOME_T, d = Math.min((0.15 + r() * 0.05) * TOME_H, row.depth - 0.01)
        if (y + t > maxH) break
        _p.copy(row.origin).addScaledVector(row.right, x + L / 2 + gauss(r) * 0.008).addScaledVector(Y, y + t / 2).addScaledVector(row.out, -d / 2 - 0.004)
        _q2.setFromAxisAngle(Z, Math.PI / 2)
        const yaw = new THREE.Quaternion().setFromAxisAngle(Y, gauss(r) * 0.06)
        _q.copy(row.quat).multiply(yaw).multiply(_q2)
        _s.set(t, L - k * 0.01, d)
        _m.compose(_p, _q, _s)
        batch.push(_m, bookColor(r, wing), pickDesign(L / t, r), 0.9, r() < 0.5 ? 1 : 0, r(), null)
        y += t
      }
      x += L + 0.02
      continue
    }
    // start a multi-volume set?
    if (setLeft <= 0) {
      if (r() < (hero ? 0.25 : 0.32)) {
        setLeft = 3 + Math.floor(r() * 9)
        setColor = bookColor(r, wing)
        setH = THREE.MathUtils.clamp((0.19 + r() * 0.1) * TOME_H, 0.15, maxH)
        setT = (0.025 + r() * 0.03) * TOME_T
        setD = Math.min((0.14 + r() * 0.06) * TOME_H, row.depth - 0.01)
        setDesign = pickDesign(setH / setT, r)
        setMat = r() < 0.55 ? 0 : 1
      } else { setLeft = 1; setColor = undefined }
    }
    let t: number, h: number, d: number, design: number, mat: number, color: THREE.Color
    if (setColor) {
      t = setT * (1 + gauss(r) * 0.06); h = setH; d = setD; design = setDesign; mat = setMat; color = bookColor(r, wing, setColor)
    } else {
      const fmt = r()
      h = (fmt < 0.15 ? 0.16 + r() * 0.03 : fmt < 0.75 ? 0.2 + r() * 0.045 : 0.26 + r() * 0.08) * TOME_H
      h = Math.min(h, maxH - r() * 0.01)
      t = THREE.MathUtils.clamp((0.016 + Math.abs(gauss(r)) * 0.035 + (h > 0.26 * TOME_H ? 0.012 : 0)) * TOME_T, 0.014 * TOME_T, 0.075 * TOME_T)
      d = THREE.MathUtils.clamp(h * (0.62 + r() * 0.12), 0.11, row.depth - 0.01)
      design = pickDesign(h / t, r); mat = r() < 0.55 ? 0 : 1; color = bookColor(r, wing)
    }
    setLeft--
    if (x + t > Math.min(len - 0.004, nextFixed - 0.002)) {
      if (nextFixed < Infinity) { x = nextFixed; continue }
      break
    }
    const lean = leanNext > 0 ? leanNext : 0
    leanNext = 0
    const recess = r() < 0.08 ? 0.015 + r() * 0.03 : r() * 0.006
    place(t, h, d, lean, color, design, mat, null, recess)
    x += r() < 0.3 ? r() * 0.002 : 0
  }
}

// ----- bays -----
export interface BayFrame { center: THREE.Vector3; quat: THREE.Quaternion; right: THREE.Vector3; out: THREE.Vector3; width: number; y0: number; y1: number; depth: number }

/** Shelving bay: carcass boxes into `boxes`, books into `batch`. */
export function buildBay(bay: BayFrame, rows: number, batch: BookBatch, boxes: { boards: BoxBatch; sides: BoxBatch; backs: BoxBatch; trim: BoxBatch }, seed: number, wing?: GenreId, opts?: { plinth?: number; cornice?: number; sides?: boolean; fixed?: Map<number, { offset: number; book: Book }[]>; hero?: boolean }) {
  const plinth = opts?.plinth ?? 0.11
  const cornice = opts?.cornice ?? 0.06
  const board = 0.028
  const side = 0.04
  const inner = bay.width - side
  const h = bay.y1 - bay.y0 - plinth - cornice
  const pitch = h / rows
  const at = (dx: number, y: number, dz: number) => bay.center.clone().addScaledVector(bay.right, dx).setY(y).addScaledVector(bay.out, dz)
  // back panel
  boxes.backs.add(at(0, (bay.y0 + bay.y1) / 2, -bay.depth + 0.01), bay.quat, new THREE.Vector3(bay.width, bay.y1 - bay.y0, 0.02))
  // side post (one per bay on its left; the next bay provides the right)
  if (opts?.sides !== false) boxes.sides.add(at(-bay.width / 2, (bay.y0 + bay.y1) / 2, -bay.depth / 2 + 0.01), bay.quat, new THREE.Vector3(side, bay.y1 - bay.y0, bay.depth + 0.02))
  // plinth & cornice
  boxes.trim.add(at(0, bay.y0 + plinth / 2, -bay.depth / 2 + 0.015), bay.quat, new THREE.Vector3(bay.width, plinth, bay.depth + 0.03))
  boxes.trim.add(at(0, bay.y1 - cornice / 2, -bay.depth / 2 + 0.03), bay.quat, new THREE.Vector3(bay.width + 0.01, cornice, bay.depth + 0.06))
  for (let i = 0; i < rows; i++) {
    const yTop = bay.y0 + plinth + i * pitch
    if (i > 0) boxes.boards.add(at(0, yTop - board / 2, -bay.depth / 2 + 0.008), bay.quat, new THREE.Vector3(inner, board, bay.depth - 0.03))
    const row: RowFrame = {
      origin: at(-inner / 2, yTop, 0),
      right: bay.right, out: bay.out, quat: bay.quat,
      length: inner, clearance: pitch - board, depth: bay.depth - 0.04,
    }
    fillRow(batch, row, seed * 31 + i * 7, wing, opts?.fixed?.get(i), opts?.hero)
  }
}

/**
 * A closed cabinet bay for the upper galleries: the same carcass as a shelving bay, faced with one
 * tall walnut door with a lower and an upper raised panel, a lock rail between them and a
 * brass-coloured pull. No books, so the galleries read as panelled archive presses.
 */
export function buildCabinet(bay: BayFrame, boxes: { boards: BoxBatch; sides: BoxBatch; backs: BoxBatch; trim: BoxBatch }) {
  const plinth = 0.14, cornice = 0.08, side = 0.04
  const at = (dx: number, y: number, dz: number) => bay.center.clone().addScaledVector(bay.right, dx).setY(y).addScaledVector(bay.out, dz)
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  boxes.backs.add(at(0, (bay.y0 + bay.y1) / 2, -bay.depth + 0.01), bay.quat, v(bay.width, bay.y1 - bay.y0, 0.02))
  boxes.sides.add(at(-bay.width / 2, (bay.y0 + bay.y1) / 2, -bay.depth / 2 + 0.01), bay.quat, v(side, bay.y1 - bay.y0, bay.depth + 0.02))
  boxes.trim.add(at(0, bay.y0 + plinth / 2, -bay.depth / 2 + 0.015), bay.quat, v(bay.width, plinth, bay.depth + 0.03))
  boxes.trim.add(at(0, bay.y1 - cornice / 2, -bay.depth / 2 + 0.03), bay.quat, v(bay.width + 0.01, cornice, bay.depth + 0.06))
  const y0 = bay.y0 + plinth, y1 = bay.y1 - cornice, h = y1 - y0
  const doorW = bay.width - side - 0.012
  const rail = y0 + h * 0.36 // lock rail height
  // one tall door per bay (two narrow ones read as pinstripes from the floor)
  boxes.sides.add(at(0, (y0 + y1) / 2, -0.02), bay.quat, v(doorW, h - 0.01, 0.03))
  // raised panels below and above the lock rail
  const m = 0.1
  boxes.boards.add(at(0, (y0 + m + rail - m * 0.6) / 2, 0.0), bay.quat, v(doorW - 2 * m, rail - m * 0.6 - (y0 + m), 0.02))
  boxes.boards.add(at(0, (rail + m * 0.6 + y1 - m) / 2, 0.0), bay.quat, v(doorW - 2 * m, y1 - m - (rail + m * 0.6), 0.02))
  // lock rail and pull
  boxes.trim.add(at(0, rail, -0.002), bay.quat, v(doorW, 0.06, 0.028))
  boxes.trim.add(at(doorW / 2 - 0.08, rail + 0.13, 0.012), bay.quat, v(0.02, 0.18, 0.024))
}

/** A bay whose front face sits at radius r and faces the rotunda centre. */
function frameAt(angle: number, r: number, width: number, y0: number, y1: number, depth: number): BayFrame {
  const center = radial(angle, r, 0, 0)
  const out = new THREE.Vector3(-Math.sin(angle), 0, -Math.cos(angle))
  return frameFacing(center, out, width, y0, y1, depth)
}
function frameFacing(center: THREE.Vector3, out: THREE.Vector3, width: number, y0: number, y1: number, depth: number): BayFrame {
  const right = new THREE.Vector3().crossVectors(Y, out)
  const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, Y, out))
  return { center, quat, right, out, width, y0, y1, depth }
}

export interface LibraryData {
  regions: { id: string; batch: BookBatch; lod: 'near' | 'far' }[]
  featured: Record<string, BookBatch>
  boxes: { boards: BoxBatch; sides: BoxBatch; backs: BoxBatch; trim: BoxBatch }
  featuredBoxes: { boards: BoxBatch; sides: BoxBatch; backs: BoxBatch; trim: BoxBatch }
}

/**
 * Shelf order inside a featured case: books you can open first (so they sit at eye level), then real
 * novels whose summaries are still to come; within each, by author and series in publication order.
 */
function caseOrder(a: Book, b: Book) {
  if (a.readable !== b.readable) return a.readable ? -1 : 1
  if (a.kind !== b.kind) return a.kind === 'summary' ? -1 : 1
  const surname = (s: string) => s.split('&')[0].trim().split(' ').pop()!.toLowerCase()
  return surname(a.author).localeCompare(surname(b.author)) || a.author.localeCompare(b.author) ||
    (a.series ?? '').replace(/#\d+$/, '').localeCompare((b.series ?? '').replace(/#\d+$/, '')) ||
    (a.year ?? 0) - (b.year ?? 0) || a.title.localeCompare(b.title)
}

/**
 * Pack a wing's books into its featured case: rows from eye level outward, each row read left to right
 * across all bays, books side by side with a hair of space. Returns per bay: row -> placed books.
 * Books that don't fit are reported (the case would need another bay).
 */
function packCase(books: Book[], bays: number, rows: number, inner: number) {
  const plan = Array.from({ length: bays }, () => new Map<number, { offset: number; book: Book }[]>())
  const ROW_ORDER = [2, 3, 1, 4, 0, 5].filter((r) => r < rows)
  let k = 0
  for (const row of ROW_ORDER) {
    for (let bay = 0; bay < bays && k < books.length; bay++) {
      let x = 0.012
      const list: { offset: number; book: Book }[] = []
      while (k < books.length) {
        const t = bookSize(books[k]).t
        if (x + t > inner - 0.008) break
        list.push({ offset: x, book: books[k] })
        x += t + 0.002
        k++
      }
      plan[bay].set(row, list)
    }
  }
  if (k < books.length && import.meta.env?.DEV) console.warn(`featured case: ${books.length - k} books did not fit`)
  return plan
}

export function generateLibrary(): LibraryData {
  const mk = () => ({ boards: new BoxBatch(), sides: new BoxBatch(), backs: new BoxBatch(), trim: new BoxBatch() })
  const boxes = mk()
  const featuredBoxes = mk()
  const regions: LibraryData['regions'] = []
  // Rotunda tiers: bays face the centre
  const R = ROTUNDA.radius
  const dA = (Math.PI * 2) / ROTUNDA.bays
  const chord = 2 * R * Math.tan(dA / 2)
  const SECT = 9 // bays per culling sector (45°)
  // Books on the ground floor only; the two galleries above are lined with closed cabinets.
  ROTUNDA.tiers.forEach((tier, ti) => {
    let batch = new BookBatch(2000)
    for (let b = 0; b < ROTUNDA.bays; b++) {
      if (ti === 0 && b % SECT === 0) {
        batch = new BookBatch(2000)
        regions.push({ id: `rotunda-${ti}-${b / SECT}`, batch, lod: 'near' })
      }
      const a = (b + 0.5) * dA
      if (ti === 0 && ARCH_ANGLES.some((oa) => Math.abs(Math.atan2(Math.sin(a - oa), Math.cos(a - oa))) < ROTUNDA.openingHalfAngle)) continue
      const f = frameAt(a, R, chord, tier.y0, tier.y1, ROTUNDA.shelfDepth)
      if (ti > 0) { buildCabinet(f, boxes); continue }
      buildBay(f, Math.round((tier.y1 - tier.y0) / ROW_PITCH), batch, boxes, 1000 * (ti + 1) + b)
    }
  })
  // Wings
  const featured: Record<string, BookBatch> = {}
  for (const w of WINGS) {
    const batch = new BookBatch(16000)
    const n = Math.floor((WING.length - 1.2) / WING.bayWidth)
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const along = WING_END - (i + 0.5) * WING.bayWidth
        const center = radial(w.angle, along, side * (WING.halfWidth), 0)
        const out = radial(w.angle, 0, -side, 0).normalize()
        const f = frameFacing(center, out, WING.bayWidth, 0, WING.shelfHeight, WING.shelfDepth)
        buildBay(f, Math.round(WING.shelfHeight / ROW_PITCH), batch, boxes, 7000 + i * 13 + (side + 1) * 500 + w.angle * 100, w.id)
      }
    }
    // end wall, flanking the featured case
    const sideW = (WING.halfWidth * 2 - WING.featured.width - 0.3) / 2
    for (const side of [-1, 1]) {
      const center = radial(w.angle, WING_END, side * (WING.featured.width / 2 + 0.15 + sideW / 2), 0)
      const out = radial(w.angle, -1, 0, 0).normalize()
      const f = frameFacing(center, out, sideW, 0, WING.shelfHeight, WING.shelfDepth)
      buildBay(f, Math.round(WING.shelfHeight / ROW_PITCH), batch, boxes, 9100 + side * 50 + w.angle * 100, w.id)
    }
    regions.push({ id: w.id, batch, lod: 'near' })

    // Featured case: every book in it is a catalogued one (real novels, then the library's own stories)
    const fb = new BookBatch(800)
    const books = BOOKS.filter((b) => b.genre === w.id).sort(caseOrder)
    const F = WING.featured
    const bw = F.width / F.bays
    const plan = packCase(books, F.bays, F.rows, bw - 0.04)
    for (let i = 0; i < F.bays; i++) {
      const lat = (i - (F.bays - 1) / 2) * bw
      const center = radial(w.angle, featuredFaceR, lat, 0)
      const out = radial(w.angle, -1, 0, 0).normalize()
      const f = frameFacing(center, out, bw, 0.0, F.height, F.depth)
      buildBay(f, F.rows, fb, featuredBoxes, 31000 + i * 17 + w.angle * 1000, w.id, { plinth: 0.16, cornice: 0.09, fixed: plan[i], hero: true })
    }
    featured[w.id] = fb
  }
  return { regions, featured, boxes, featuredBoxes }
}
