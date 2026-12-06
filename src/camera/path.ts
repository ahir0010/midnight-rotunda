import * as THREE from 'three'
import { buildPathKeys, pitchTo, STOPS, yawTo } from '../world/layout'

/**
 * The guided walk. Two Catmull-Rom curves share one parameter t:
 *  - pos:    camera position
 *  - orient: (yaw, pitch, 0), yaw unwrapped so it never spins the long way round
 * Scroll maps to t through a timeline that holds ("dwells") at every stop.
 */
const keys = buildPathKeys()

const yaws: number[] = []
keys.forEach((k, i) => {
  let y = yawTo(k.pos, k.look)
  if (i > 0) {
    const prev = yaws[i - 1]
    while (y - prev > Math.PI) y -= Math.PI * 2
    while (y - prev < -Math.PI) y += Math.PI * 2
  }
  yaws.push(y)
})

export const posCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.pos), false, 'centripetal', 0.5)
export const orientCurve = new THREE.CatmullRomCurve3(
  keys.map((k, i) => new THREE.Vector3(yaws[i], pitchTo(k.pos, k.look), 0)),
  false,
  'catmullrom',
  0.5,
)
posCurve.arcLengthDivisions = 2000
const N = keys.length
const tOfKey = (i: number) => i / (N - 1)

// arc length at each key
const lengths = posCurve.getLengths(2000)
const total = lengths[lengths.length - 1]
const arcAtT = (t: number) => {
  const f = t * (lengths.length - 1)
  const i = Math.floor(f)
  const a = lengths[Math.min(i, lengths.length - 1)]
  const b = lengths[Math.min(i + 1, lengths.length - 1)]
  return a + (b - a) * (f - i)
}

export interface Stop { id: string; label: string; wing?: string; t: number; arc: number; scroll: number }

const stopKeyIdx = STOPS.map((s) => keys.findIndex((k) => k.stop === s.id))

// timeline in "units" (≈ metres of travel); each stop dwells for DWELL units
const DWELL = 7
interface Seg { u0: number; u1: number; kind: 'dwell' | 'travel'; t0: number; t1: number; a0: number; a1: number }
const segs: Seg[] = []
let u = 0
stopKeyIdx.forEach((ki, si) => {
  const t = tOfKey(ki)
  const a = arcAtT(t)
  segs.push({ u0: u, u1: u + DWELL, kind: 'dwell', t0: t, t1: t, a0: a, a1: a })
  u += DWELL
  const next = stopKeyIdx[si + 1]
  if (next !== undefined) {
    const tn = tOfKey(next)
    const an = arcAtT(tn)
    const len = an - a
    segs.push({ u0: u, u1: u + len, kind: 'travel', t0: t, t1: tn, a0: a, a1: an })
    u += len
  }
})
export const TIMELINE_UNITS = u
/** Pixels of page scroll per unit of timeline. */
export const PX_PER_UNIT = 70
export const SCROLL_HEIGHT = TIMELINE_UNITS * PX_PER_UNIT

export const stops: Stop[] = STOPS.map((s, i) => {
  const seg = segs.filter((g) => g.kind === 'dwell')[i]
  return { ...s, t: seg.t0, arc: seg.a0, scroll: ((seg.u0 + seg.u1) / 2) * PX_PER_UNIT }
})

const smoother = (x: number) => x * x * x * (x * (x * 6 - 15) + 10)

/** Map an arc length to curve parameter t. */
export function tAtArc(arc: number) {
  return posCurve.getUtoTmapping(0, THREE.MathUtils.clamp(arc, 0, total))
}

/** Scroll in px -> path parameter t (with dwell at stops, eased travel). */
export function tAtScroll(px: number) {
  const uu = THREE.MathUtils.clamp(px / PX_PER_UNIT, 0, TIMELINE_UNITS)
  for (const g of segs) {
    if (uu <= g.u1) {
      if (g.kind === 'dwell') return g.t0
      const f = smoother((uu - g.u0) / (g.u1 - g.u0))
      return tAtArc(g.a0 + (g.a1 - g.a0) * f)
    }
  }
  return 1
}

/** Index of the stop whose dwell contains (or is nearest to) the scroll position, and whether we are dwelling. */
export function stopAtScroll(px: number): { index: number; dwelling: boolean; nearest: number } {
  const uu = px / PX_PER_UNIT
  let idx = 0
  let best = Infinity
  segs.forEach((g) => {
    if (g.kind !== 'dwell') return
    const i = segs.filter((s) => s.kind === 'dwell').indexOf(g)
    const d = uu < g.u0 ? g.u0 - uu : uu > g.u1 ? uu - g.u1 : 0
    if (d < best) { best = d; idx = i }
  })
  return { index: idx, dwelling: best < 0.6, nearest: best }
}

export const pathLength = total
