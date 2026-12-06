import * as THREE from 'three'
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { orientCurve, posCurve, stopAtScroll, tAtScroll } from './path'
import { getLenis, scrollY } from './scroll'
import { useStore, prefersReducedMotion } from '../state/store'
import { EYE, ROTUNDA, WINGS, walkable } from '../world/layout'
import { cameraPose } from '../ui/cameraPose'

/** Frame-rate independent exponential approach. */
export const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt)

const tmpPos = new THREE.Vector3()
const tmpOri = new THREE.Vector3()

function zoneOf(p: THREE.Vector3) {
  const r = Math.hypot(p.x, p.z)
  if (r < ROTUNDA.radius) return 'rotunda'
  const a = Math.atan2(p.x, p.z)
  if (Math.abs(a) < 0.3) return 'vestibule'
  let best = WINGS[0], bd = Infinity
  for (const w of WINGS) {
    const d = Math.abs(Math.atan2(Math.sin(a - w.angle), Math.cos(a - w.angle)))
    if (d < bd) { bd = d; best = w }
  }
  return best.id
}

export function CameraRig() {
  const { camera, gl } = useThree()
  const s = useRef({
    yaw: 0, pitch: 0, // smoothed path orientation
    lookX: 0, lookY: 0, // smoothed mouse-look offset
    pointerX: 0, pointerY: 0,
    dragYaw: 0, dragPitch: 0,
    roamYaw: 0, roamPitch: 0,
    keys: new Set<string>(),
    init: false,
    lastZone: '',
    lastStop: -1,
    lastDwell: true,
  })

  // dev: stand anywhere and look somewhere (tests and screenshots), in free-roam mode
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as { __mr?: Record<string, unknown> }
    ;(w.__mr ??= {}).lookFrom = (x: number, z: number, yaw: number, pitch = 0, y = EYE) => {
      useStore.getState().set({ roam: true })
      camera.position.set(x, y, z)
      camera.rotation.set(pitch, yaw, 0, 'YXZ')
      s.current.roamYaw = yaw; s.current.roamPitch = pitch
    }
  }, [camera])

  // pointer: gentle look-around; drag adds a larger offset (touch and mouse)
  useEffect(() => {
    const st = s.current
    let dragging = false, lx = 0, ly = 0, moved = 0
    const onMove = (e: PointerEvent) => {
      st.pointerX = (e.clientX / window.innerWidth) * 2 - 1
      st.pointerY = (e.clientY / window.innerHeight) * 2 - 1
      if (useStore.getState().roam && document.pointerLockElement) {
        st.roamYaw -= e.movementX * 0.0022
        st.roamPitch = THREE.MathUtils.clamp(st.roamPitch - e.movementY * 0.0022, -1.2, 1.2)
        return
      }
      if (dragging) {
        const dx = e.clientX - lx, dy = e.clientY - ly
        moved += Math.abs(dx) + Math.abs(dy)
        lx = e.clientX; ly = e.clientY
        st.dragYaw = THREE.MathUtils.clamp(st.dragYaw + dx * 0.003, -1.1, 1.1)
        st.dragPitch = THREE.MathUtils.clamp(st.dragPitch + dy * 0.002, -0.5, 0.5)
      }
    }
    const onDown = (e: PointerEvent) => {
      if (e.target !== gl.domElement) return
      if (useStore.getState().roam) { gl.domElement.requestPointerLock?.(); return }
      dragging = true; moved = 0; lx = e.clientX; ly = e.clientY
    }
    const onUp = () => { dragging = false; void moved }
    const kd = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      st.keys.add(e.code)
      if (e.code === 'KeyF' && !useStore.getState().readerOpen && !useStore.getState().catalogueOpen) {
        useStore.getState().set({ roam: !useStore.getState().roam })
      }
      if (useStore.getState().roam && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault()
    }
    const ku = (e: KeyboardEvent) => st.keys.delete(e.code)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
    }
  }, [gl])

  // entering/leaving roam: hand orientation over, lock/unlock scroll
  useEffect(() => useStore.subscribe((st, prev) => {
    if (st.roam === prev.roam) return
    const r = s.current
    const lenis = getLenis()
    if (st.roam) {
      r.roamYaw = camera.rotation.y; r.roamPitch = camera.rotation.x
      lenis?.stop()
    } else {
      document.exitPointerLock?.()
      lenis?.start()
    }
  }), [camera])

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 20)
    const st = s.current
    const store = useStore.getState()
    const lenis = getLenis()
    if (lenis) lenis.raf(state.clock.elapsedTime * 1000)
    camera.rotation.order = 'YXZ'
    const reduced = prefersReducedMotion()

    if (store.roam) {
      // free roam: WASD / arrows, shift to hurry, collisions against the floor plan
      const k = st.keys
      const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)
      const sd = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0)
      const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 4.2 : 2.0) * dt
      const yaw = st.roamYaw
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
      const rx = Math.cos(yaw), rz = -Math.sin(yaw)
      const dx = (fx * f + rx * sd) * speed, dz = (fz * f + rz * sd) * speed
      const p = camera.position
      if (walkable(p.x + dx, p.z)) p.x += dx
      if (walkable(p.x, p.z + dz)) p.z += dz
      p.y += (EYE - p.y) * damp(6, dt)
      camera.rotation.y += (st.roamYaw - camera.rotation.y) * damp(18, dt)
      camera.rotation.x += (st.roamPitch - camera.rotation.x) * damp(18, dt)
    } else {
      // guided walk: the scroll sets a target on the path; the camera eases toward it
      const y = scrollY()
      const t = tAtScroll(y)
      posCurve.getPoint(t, tmpPos)
      orientCurve.getPoint(t, tmpOri)
      if (!st.init) {
        camera.position.copy(tmpPos)
        st.yaw = tmpOri.x; st.pitch = tmpOri.y
        st.init = true
      }
      const kPos = reduced ? 9 : 4.2
      camera.position.lerp(tmpPos, damp(kPos, dt))
      // keep yaw continuous with the camera's current heading
      let ty = tmpOri.x
      while (ty - st.yaw > Math.PI) ty -= Math.PI * 2
      while (ty - st.yaw < -Math.PI) ty += Math.PI * 2
      st.yaw += (ty - st.yaw) * damp(reduced ? 9 : 4.6, dt)
      st.pitch += (tmpOri.y - st.pitch) * damp(reduced ? 9 : 4.6, dt)
      // look-around: hover offset is small; drag offset decays back slowly when idle
      const holding = store.pullPhase !== 'idle'
      const atShelf = store.dwelling && store.stopIndex >= 2
      const amt = holding ? 0.12 : atShelf ? 0.08 : 1 // near-still at a shelf, so spines do not drift under the cursor
      const tx = -st.pointerX * 0.16 * amt + st.dragYaw
      const tyy = -st.pointerY * 0.09 * amt + st.dragPitch
      st.lookX += (tx - st.lookX) * damp(2.6, dt)
      st.lookY += (tyy - st.lookY) * damp(2.6, dt)
      st.dragYaw *= 1 - damp(0.35, dt)
      st.dragPitch *= 1 - damp(0.35, dt)
      camera.rotation.y = st.yaw + st.lookX
      camera.rotation.x = st.pitch + st.lookY
      camera.rotation.z = 0

      const { index, dwelling } = stopAtScroll(y)
      if (index !== st.lastStop || dwelling !== st.lastDwell || Math.abs(store.progress - t) > 0.002) {
        st.lastStop = index; st.lastDwell = dwelling
        store.set({ stopIndex: index, dwelling, progress: t })
      }
    }
    cameraPose.x = camera.position.x; cameraPose.z = camera.position.z; cameraPose.yaw = camera.rotation.y
    const z = zoneOf(camera.position)
    if (z !== st.lastZone) { st.lastZone = z; store.set({ zone: z }) }
  })
  return null
}
