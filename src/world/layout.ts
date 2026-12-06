// Single source of truth for the library's dimensions (metres).
// Phase 2: the Blender build scripts in /blender will read these same numbers.
import * as THREE from 'three'

export const ROTUNDA = {
  radius: 13, // shelf face radius
  shelfDepth: 0.4,
  bays: 72, // 5 degrees each
  tiers: [
    { y0: 0, y1: 5.2 },
    { y0: 5.45, y1: 9.55 },
    { y0: 9.8, y1: 13.6 },
  ],
  balconies: [5.2, 9.55], // slab bottoms; slab is 0.25 thick
  balconyInner: 11.7,
  cornice: 13.6,
  domeBase: 14.8,
  domeRadius: 13.4,
  oculus: 2.2,
  openingHalfAngle: THREE.MathUtils.degToRad(10),
  openingHeight: 5.2,
}

export const WING = {
  start: 13.4, // radius where the wing hall begins
  length: 16,
  halfWidth: 3.2,
  shelfHeight: 5.0,
  vaultSpring: 6.2,
  shelfDepth: 0.38,
  bayWidth: 1.0,
  featured: { width: 4.75, height: 3.3, depth: 0.42, bays: 5, rows: 6 }, // five bays: holds every book in a wing (~250)
}
export const WING_END = WING.start + WING.length // 29.4

export const VESTIBULE = { start: 13.4, end: 24, halfWidth: 2.6, height: 7.2, doorR: 19 }

export type GenreId = 'fantasy' | 'sci-fi'

export interface WingDef {
  id: GenreId
  name: string
  subtitle: string
  angle: number // radians; direction = (sin a, 0, cos a)
  accent: string
}

const deg = THREE.MathUtils.degToRad
// Entrance is angle 0 (+z). The ground floor has five arches at 72° steps: the doors, two open wings
// (the nearest arches, left and right of the doors) and two sealed arches with closed doors.
export const WINGS: WingDef[] = [
  { id: 'fantasy', name: 'Fantasy', subtitle: 'Epic quests · dragons · dark crowns', angle: deg(-72), accent: '#a4432c' },
  { id: 'sci-fi', name: 'Science Fiction', subtitle: 'Starships · far futures · strange worlds', angle: deg(72), accent: '#2b6a8a' },
]
/** Arches you can walk through: the entrance and the wings. */
export const OPENING_ANGLES = [0, ...WINGS.map((w) => w.angle)]
/** Arches closed by a pair of doors (no wing behind them). */
export const SEALED_ANGLES = [deg(-144), deg(144)]
/** Every arch in the ground-floor ring (no shelving there). */
export const ARCH_ANGLES = [...OPENING_ANGLES, ...SEALED_ANGLES]

/** Point in a radial frame: r along the axis at `angle`, `lat` to the right, height y. */
export function radial(angle: number, r: number, lat = 0, y = 0, out = new THREE.Vector3()) {
  const s = Math.sin(angle), c = Math.cos(angle)
  // right-hand perpendicular when looking outward along the axis
  return out.set(s * r - c * lat, y, c * r + s * lat)
}
/** Yaw (camera rotation.y) that looks outward along `angle`. */
export const yawOut = (angle: number) => angle + Math.PI
export const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(-(to.x - from.x), -(to.z - from.z))
export const pitchTo = (from: THREE.Vector3, to: THREE.Vector3) =>
  Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z))

export const EYE = 1.62

// ---------- camera path ----------
export interface PathKey { pos: THREE.Vector3; look: THREE.Vector3; stop?: string }
export interface StopDef { id: string; label: string; wing?: GenreId }

export const STOPS: StopDef[] = [
  { id: 'doors', label: 'The Great Doors' },
  { id: 'rotunda', label: 'The Midnight Rotunda' },
  ...WINGS.map((w) => ({ id: w.id, label: w.name, wing: w.id })),
]

/** Distance of the camera from the featured case face when stopped. */
export const SHELF_VIEW_DIST = 2.15
export const featuredFaceR = WING_END - WING.featured.depth - 0.25 // case protrudes from end wall

export function buildPathKeys(): PathKey[] {
  const k: PathKey[] = []
  const P = (a: number, r: number, lat: number, y: number) => radial(a, r, lat, y)
  // vestibule and doors
  k.push({ pos: P(0, 23.2, 0, EYE), look: P(0, 12, 0, 3.2), stop: 'doors' })
  k.push({ pos: P(0, 17.2, 0, EYE + 0.1), look: P(0, 4, 0, 4.5) })
  k.push({ pos: P(0, 9.5, 0.4, EYE + 0.2), look: P(Math.PI, 6, 0, 9) })
  k.push({ pos: P(0, 4.6, 0, EYE + 0.15), look: P(Math.PI, 13, 0, 11.5), stop: 'rotunda' })
  for (const w of WINGS) {
    const a = w.angle
    const fr = featuredFaceR
    k.push({ pos: P(a, 5.5, -1.2, EYE + 0.1), look: P(a, 22, 0, 2.6) })
    k.push({ pos: P(a, 14.2, -1.45, EYE), look: P(a, 27, -0.3, 2.0) })
    k.push({ pos: P(a, 22.5, -1.3, EYE), look: P(a, fr + 1, 0, 1.6) })
    k.push({ pos: P(a, fr - SHELF_VIEW_DIST, 0, EYE), look: P(a, fr, 0, 1.5), stop: w.id })
    k.push({ pos: P(a, fr - 3.4, 1.0, EYE), look: P(a, fr - 3.0, 4, 1.8) })
    k.push({ pos: P(a, 22, 1.45, EYE), look: P(a, 12, 0.4, 2.4) })
    k.push({ pos: P(a, 13.8, 1.4, EYE + 0.1), look: P(0, 0, 0, 3.2) })
  }
  return k
}

// ---------- walkable area for free roam ----------
export function walkable(x: number, z: number): boolean {
  const r = Math.hypot(x, z)
  if (r < 1.9) return false // central catalogue desk
  if (r < ROTUNDA.radius - 0.45) return true
  const a = Math.atan2(x, z)
  for (const oa of OPENING_ANGLES) {
    // project into the opening's frame
    const s = Math.sin(oa), c = Math.cos(oa)
    const along = x * s + z * c
    const lat = -x * c + z * s
    if (oa === 0) {
      if (along > 12 && along < VESTIBULE.end - 0.5 && Math.abs(lat) < VESTIBULE.halfWidth - 0.4) return true
      continue
    }
    if (along > 12 && along < WING_END - 0.95 && Math.abs(lat) < WING.halfWidth - 0.4) {
      // inside the wing; keep clear of the reading table
      const mid = WING.start + WING.length * 0.46
      if (Math.abs(along - mid) < 1.75 && Math.abs(lat) < 0.95) return false
      if (along < WING.start + 0.2 && Math.abs(lat) > 2.1) return false
      return true
    }
  }
  void a
  return false
}
