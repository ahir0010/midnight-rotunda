import * as THREE from 'three'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { getLibrary, applyBatch, bookGeoNear } from '../world/Shelving'
import type { BookBatch } from '../world/shelves'
import { WINGS, featuredFaceR, radial } from '../world/layout'
import { useStore } from '../state/store'
import { damp } from '../camera/CameraRig'
import { stops } from '../camera/path'
import { sfx } from '../audio/ambience'
import { prefetchBook } from '../content'
import { prepareCover } from './PulledBook'

export interface ShelfEntry { mesh: THREE.InstancedMesh; batch: BookBatch; wing: string }
/** bookId -> where it lives on the featured shelves */
export const registry = new Map<string, ShelfEntry & { index: number }>()
export const shelves = new Map<string, ShelfEntry>()

/** Hover state per shelf: targets and current values, animated toward each other (~150 ms). */
const anim = new Map<string, { target: Float32Array; nudge: Float32Array }>()
/** Delay before a hovered book's cover is prepared (see onMove). */
let restTimer = 0

export function setHidden(wing: string, index: number, hidden: boolean) {
  const e = shelves.get(wing)
  if (!e) return
  const a = e.mesh.geometry.getAttribute('aState') as THREE.InstancedBufferAttribute
  a.setY(index, hidden ? 1 : 0)
  a.needsUpdate = true
}

function Shelf({ wingId, batch, material }: { wingId: string; batch: BookBatch; material: THREE.Material }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const geo = useMemo(() => bookGeoNear.clone(), [])
  const wing = WINGS.find((w) => w.id === wingId)!
  const center = useMemo(() => radial(wing.angle, featuredFaceR, 0, 1.4), [wing])
  useLayoutEffect(() => {
    applyBatch(ref.current, batch)
    const entry = { mesh: ref.current, batch, wing: wingId }
    shelves.set(wingId, entry)
    batch.bookIds.forEach((id, i) => { if (id) registry.set(id, { ...entry, index: i }) })
    anim.set(wingId, { target: new Float32Array(batch.count), nudge: new Float32Array(batch.count) })
  }, [batch, wingId])

  const active = () => {
    const s = useStore.getState()
    if (s.readerOpen || s.catalogueOpen) return false
    if (s.pullPhase !== 'idle' && s.pullPhase !== 'held') return false
    return true
  }
  const near = (e: ThreeEvent<PointerEvent>) => e.camera.position.distanceTo(center) < 4.2
  /** Neighbouring spines overlap at grazing angles: if a catalogued book is within a few cm of the first hit, that's the one meant. */
  const pick = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    const hits = e.intersections.filter((h) => h.object === ref.current && h.instanceId !== undefined)
    if (!hits.length) return e.instanceId
    const first = hits[0]
    const cat = hits.find((h) => h.distance - first.distance < 0.05 && batch.bookIds[h.instanceId!])
    return (cat ?? first).instanceId
  }

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (!active() || !near(e) || e.instanceId === undefined) return
    if (e.pointerType === 'touch') return
    e.stopPropagation()
    const s = useStore.getState()
    if (s.pullPhase === 'held') return
    const inst = pick(e)!
    if (s.hovered?.shelf !== wingId || s.hovered.instance !== inst) {
      s.set({ hovered: { shelf: wingId, instance: inst } })
      // prepare the cover only once the pointer rests on a book: sweeping across a row used to start
      // a build for every spine it crossed, and several builds at once made hovering stutter
      clearTimeout(restTimer)
      const hid = batch.bookIds[inst]
      if (hid) restTimer = window.setTimeout(() => {
        const h = useStore.getState().hovered
        if (h?.shelf === wingId && batch.bookIds[h.instance] === hid) { prefetchBook(hid); prepareCover(hid) }
      }, 180)
      document.body.style.cursor = 'pointer'
    }
  }
  const onOut = () => {
    const s = useStore.getState()
    if (s.hovered?.shelf === wingId) { s.set({ hovered: null }); document.body.style.cursor = '' }
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!active() || e.instanceId === undefined || !near(e as unknown as ThreeEvent<PointerEvent>)) return
    e.stopPropagation()
    const s = useStore.getState()
    const i = pick(e)!
    const pe = e.nativeEvent as PointerEvent
    if (pe.pointerType === 'touch') {
      // first tap = hover, second tap on the same book = select
      if (!(s.armed?.shelf === wingId && s.armed.instance === i)) { s.set({ armed: { shelf: wingId, instance: i }, hovered: { shelf: wingId, instance: i } }); return }
    }
    if (s.pullPhase === 'held') return
    const id = batch.bookIds[i]
    if (id) {
      prefetchBook(id)
      s.set({ pulledBookId: id, pullPhase: 'pulling', hovered: null, armed: null })
      document.body.style.cursor = ''
      sfx('pull')
    } else {
      // uncatalogued volume: a small nudge out and back
      anim.get(wingId)!.nudge[i] = 1
      sfx('tap')
    }
  }

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 20)
    const s = useStore.getState()
    const a = anim.get(wingId)
    if (!a || !ref.current) return
    const attr = ref.current.geometry.getAttribute('aState') as THREE.InstancedBufferAttribute
    if (!attr) return
    const arr = attr.array as Float32Array
    // targets
    a.target.fill(0)
    if (s.hovered?.shelf === wingId) a.target[s.hovered.instance] = 1
    if (s.focusBookId) {
      const r = registry.get(s.focusBookId)
      const atStop = s.dwelling && stops[s.stopIndex]?.id === wingId
      if (r && r.wing === wingId && atStop) a.target[r.index] = 0.55 + 0.45 * Math.sin(state.clock.elapsedTime * 5)
    }
    const k = damp(20, dt)
    let dirty = false
    for (let i = 0; i < a.target.length; i++) {
      let tgt = a.target[i]
      if (a.nudge[i] > 0) {
        tgt = Math.max(tgt, a.nudge[i] > 0.5 ? 0.6 : 0)
        a.nudge[i] = Math.max(0, a.nudge[i] - dt * 2.4)
      }
      const cur = arr[i * 2]
      if (Math.abs(cur - tgt) > 0.0005) { arr[i * 2] = cur + (tgt - cur) * k; dirty = true }
      else if (cur !== tgt) { arr[i * 2] = tgt; dirty = true }
    }
    if (dirty) attr.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={ref}
      args={[geo, material, batch.count]}
      castShadow
      receiveShadow
      onPointerMove={onMove}
      onPointerOut={onOut}
      onClick={onClick}
    />
  )
}

export function FeaturedShelves({ material }: { material: THREE.Material }) {
  const lib = getLibrary()
  return (
    <group>
      {Object.entries(lib.featured).map(([id, batch]) => <Shelf key={id} wingId={id} batch={batch} material={material} />)}
    </group>
  )
}
