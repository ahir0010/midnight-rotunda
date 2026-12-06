import * as THREE from 'three'
import { registry } from './interaction/FeaturedShelves'
import { useStore, PRESETS } from './state/store'

/** Dev-only helpers used by scripts/screenshots.mjs. */
export function installDevHooks(camera: THREE.Camera, size: { width: number; height: number }, scene?: THREE.Scene, gl?: THREE.WebGLRenderer) {
  if (!import.meta.env.DEV) return
  const w = window as unknown as { __mr: Record<string, unknown> }
  w.__mr = w.__mr ?? {}
  w.__mr.store = useStore
  w.__mr.presets = PRESETS
  w.__mr.cam = camera
  w.__mr.gl = gl
  w.__mr.scene = scene
  w.__mr.registry = registry
  w.__mr.THREE = THREE
  w.__mr.timeCover = async () => { const { makeCover } = await import('./world/covers'); const { BOOKS } = await import('./content'); const b = { ...BOOKS[0], id: 'tmp' + Math.random() }; const t0 = performance.now(); makeCover(b as never); return performance.now() - t0 }
  w.__mr.exportHall = async () => {
    const { exportHall } = await import('./dev/exportHall')
    const r = exportHall(scene!, w.__mr.mats as Record<string, unknown>)
    let bin = ''
    const CH = 0x8000
    for (let i = 0; i < r.glb.length; i += CH) bin += String.fromCharCode(...r.glb.subarray(i, i + CH))
    return { glb: btoa(bin), lights: r.lights, stats: r.stats }
  }
  w.__mr.bookScreen = (id: string) => {
    const e = registry.get(id)
    if (!e) return null
    const v = new THREE.Vector3().fromArray(e.batch.centers, e.index * 3)
    v.project(camera)
    return { x: (v.x * 0.5 + 0.5) * size.width, y: (-v.y * 0.5 + 0.5) * size.height }
  }
  w.__mr.fps = (ms = 3000) => new Promise<number>((res) => {
    let n = 0
    const t0 = performance.now()
    const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res((n * 1000) / (performance.now() - t0)) }
    requestAnimationFrame(f)
  })
}
