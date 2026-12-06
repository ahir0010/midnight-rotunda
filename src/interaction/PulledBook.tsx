import * as THREE from 'three'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { bookById, bookSize, type Book } from '../content'
import { registry, setHidden } from './FeaturedShelves'
import { bookGeoNear } from '../world/Shelving'
import { leatherImage, makeCover, prepareCoverInSteps, releaseCanvases, setCoverRenderer, type CoverSet } from '../world/covers'
import { useStore, prefersReducedMotion } from '../state/store'
import { sfx } from '../audio/ambience'

/** Prepare one cover in idle time (called on hover), so taking the book down never stalls. */
export function prepareCover(id: string) {
  const book = bookById(id)
  if (!book) return
  const img = leatherImage()
  const run = () => prepareCoverInSteps(book, img)
  if (!img.complete) { img.addEventListener('load', run, { once: true }); return }
  run()
}

/** Where the held book sits relative to the camera (camera space), for each phase. */
function heldPose(camera: THREE.Camera, phase: 'held' | 'open', aspect: number) {
  const narrow = aspect < 0.9
  const p = new THREE.Vector3(), q = new THREE.Quaternion()
  // distances scale with the book: tomes are 1.5x the size these were tuned for (see bookSize)
  const k = 1.5
  if (phase === 'held') p.set((narrow ? 0 : -0.15) * k, (narrow ? 0.07 : -0.005) * k, -0.6 * k)
  else p.set(0.085 * k, 0.0, -0.42 * k)
  p.applyMatrix4(camera.matrixWorld)
  // book local +x (front cover) faces the camera
  q.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2))
  if (phase === 'held') q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.04, 0.22, -0.03)))
  return { p, q }
}

/** The pulled book's cover materials (shared with the warm-up below, so both compile the same shaders). */
export function coverMaterials(cover: CoverSet, book: Book) {
  return {
    outer: new THREE.MeshStandardMaterial({ map: cover.map, bumpMap: cover.bump, bumpScale: 1.6, roughnessMap: cover.orm, metalnessMap: cover.orm, aoMap: cover.orm, metalness: 1, roughness: 1, envMapIntensity: 1.3 }),
    inner: new THREE.MeshStandardMaterial({ map: cover.inner, roughness: 0.8 }),
    edge: new THREE.MeshStandardMaterial({ color: book.cover.color, roughness: 0.6 }),
    page: new THREE.MeshStandardMaterial({ map: cover.titlePage, roughness: 0.92 }),
  }
}

/**
 * A stand-in for a pulled book's boards and pages, drawn once behind the loading screen so taking the
 * first book down doesn't compile its shaders mid-animation (that cost ~640 ms). Dispose after use.
 */
export function makeWarmBook(cover: CoverSet, book: Book) {
  const mats = coverMaterials(cover, book)
  const g = new THREE.Group()
  const plane = new THREE.PlaneGeometry(0.2, 0.3)
  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.3, 0.2), mats.edge)
  edge.castShadow = true
  g.add(edge, new THREE.Mesh(plane, mats.outer), new THREE.Mesh(plane, mats.inner), new THREE.Mesh(plane, mats.page))
  g.traverse((o) => { o.frustumCulled = false })
  return {
    group: g,
    dispose: () => { plane.dispose(); edge.geometry.dispose(); for (const m of Object.values(mats)) m.dispose() },
  }
}

function BookModel({ book, material, cover, group, hinge }: { book: Book; material: THREE.Material; cover: CoverSet; group: React.RefObject<THREE.Group | null>; hinge: React.RefObject<THREE.Group | null> }) {
  const size = bookSize(book)
  const entry = registry.get(book.id)!
  const body = useMemo(() => {
    const g = bookGeoNear.clone()
    const one = (attr: string, k: number) => {
      const src = entry.mesh.geometry.getAttribute(attr) as THREE.InstancedBufferAttribute
      return new THREE.InstancedBufferAttribute(new Float32Array((src.array as Float32Array).slice(entry.index * k, entry.index * k + k)), k)
    }
    g.setAttribute('aDesign', one('aDesign', 1))
    g.setAttribute('aMisc', one('aMisc', 4))
    g.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(2), 2))
    const m = new THREE.InstancedMesh(g, material, 1)
    m.setMatrixAt(0, new THREE.Matrix4().makeScale(size.t, size.h, size.w))
    m.setColorAt(0, new THREE.Color(book.cover.color))
    m.frustumCulled = false
    m.castShadow = true
    return m
  }, [book, material, entry, size])
  const mats = useMemo(() => coverMaterials(cover, book), [cover, book])
  const bt = 0.0032 // board thickness
  const coverW = size.w + 0.002, coverH = size.h + 0.004
  return (
    <group ref={group}>
      <primitive object={body} />
      {/* title page under the front board */}
      <mesh position={[size.t / 2 + 0.0004, 0, -0.004]} rotation={[0, Math.PI / 2, 0]} material={mats.page}>
        <planeGeometry args={[size.w - 0.018, size.h - 0.012]} />
      </mesh>
      {/* front board, hinged at the spine edge */}
      <group ref={hinge} position={[size.t / 2, 0, size.w / 2 - 0.004]}>
        <group position={[bt / 2 + 0.0006, 0, -coverW / 2 + 0.006]}>
          <mesh material={mats.edge} castShadow>
            <boxGeometry args={[bt, coverH, coverW]} />
          </mesh>
          <mesh position={[bt / 2 + 0.0003, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.outer}>
            <planeGeometry args={[coverW, coverH]} />
          </mesh>
          <mesh position={[-bt / 2 - 0.0003, 0, 0]} rotation={[0, -Math.PI / 2, 0]} material={mats.inner}>
            <planeGeometry args={[coverW - 0.01, coverH - 0.01]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

export function PulledBook({ material }: { material: THREE.Material }) {
  const pulledId = useStore((s) => s.pulledBookId)
  const book = pulledId ? bookById(pulledId) : undefined
  const [cover, setCover] = useState<CoverSet | null>(null)
  const group = useRef<THREE.Group>(null)
  const hinge = useRef<THREE.Group>(null)
  const { camera, size, gl } = useThree()
  const tl = useRef<gsap.core.Timeline | null>(null)
  const follow = useRef<'none' | 'held' | 'open'>('none')
  const leather = useRef<HTMLImageElement | undefined>(undefined)
  useEffect(() => { leather.current = leatherImage(); setCoverRenderer(gl) }, [gl])
  useEffect(() => {
    if (!book) { setCover(null); return }
    const c = makeCover(book, leather.current?.complete ? leather.current : undefined)
    for (const t of [c.map, c.orm, c.bump, c.inner, c.titlePage]) gl.initTexture(t)
    releaseCanvases(c)
    setCover(c)
  }, [book, gl])

  // pull sequence
  useLayoutEffect(() => {
    if (!book || !cover || !group.current) return
    const entry = registry.get(book.id)!
    const g = group.current
    const m = new THREE.Matrix4().fromArray(entry.batch.matrices, entry.index * 16)
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3()
    m.decompose(p0, q0, s0)
    // the shelf "out" axis is the book's local +z
    const out = new THREE.Vector3(0, 0, 1).applyQuaternion(q0)
    g.position.copy(p0)
    g.quaternion.copy(q0)
    setHidden(entry.wing, entry.index, true)
    const reduced = prefersReducedMotion()
    const state = { k: 0 }
    const from = { p: p0.clone(), q: q0.clone() }
    const slid = p0.clone().addScaledVector(out, 0.2).add(new THREE.Vector3(0, 0.01, 0))
    tl.current?.kill()
    const t = gsap.timeline()
    t.to(g.position, { x: slid.x, y: slid.y, z: slid.z, duration: reduced ? 0.15 : 0.42, ease: 'power2.out' })
    t.add(() => { from.p.copy(g.position); from.q.copy(g.quaternion) })
    t.to(state, {
      k: 1, duration: reduced ? 0.35 : 1.05, ease: 'power3.inOut',
      onUpdate: () => {
        const target = heldPose(camera, 'held', size.width / size.height)
        g.position.lerpVectors(from.p, target.p, state.k)
        // lift in an arc
        g.position.y += Math.sin(state.k * Math.PI) * 0.06
        g.quaternion.slerpQuaternions(from.q, target.q, state.k)
      },
    })
    t.add(() => { follow.current = 'held'; useStore.getState().set({ pullPhase: 'held' }) })
    tl.current = t
    return () => { t.kill() }
  }, [book, cover, camera, size])

  // react to phase changes requested by the UI (open / return)
  useEffect(() => useStore.subscribe((s, prev) => {
    if (s.pullPhase === prev.pullPhase || !group.current || !hinge.current) return
    const g = group.current, h = hinge.current
    const reduced = prefersReducedMotion()
    if (s.pullPhase === 'opening') {
      follow.current = 'none'
      const from = { p: g.position.clone(), q: g.quaternion.clone() }
      const st = { k: 0 }
      tl.current?.kill()
      const t = gsap.timeline()
      t.to(st, { k: 1, duration: reduced ? 0.3 : 0.8, ease: 'power2.inOut', onUpdate: () => {
        const target = heldPose(camera, 'open', size.width / size.height)
        g.position.lerpVectors(from.p, target.p, st.k)
        g.quaternion.slerpQuaternions(from.q, target.q, st.k)
      } })
      t.add(() => sfx('open'), '-=0.3')
      t.to(h.rotation, { y: -Math.PI * 0.97, duration: reduced ? 0.3 : 0.95, ease: 'power2.inOut' }, '-=0.35')
      t.add(() => { follow.current = 'open'; useStore.getState().set({ pullPhase: 'open', readerOpen: true }) })
      tl.current = t
    }
    if (s.pullPhase === 'returning') {
      follow.current = 'none'
      const id = prev.pulledBookId ?? s.pulledBookId
      const entry = id ? registry.get(id) : undefined
      if (!entry) { useStore.getState().set({ pulledBookId: null, pullPhase: 'idle' }); return }
      const m = new THREE.Matrix4().fromArray(entry.batch.matrices, entry.index * 16)
      const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3()
      m.decompose(p0, q0, s0)
      const out = new THREE.Vector3(0, 0, 1).applyQuaternion(q0)
      const slid = p0.clone().addScaledVector(out, 0.2).add(new THREE.Vector3(0, 0.01, 0))
      const from = { p: g.position.clone(), q: g.quaternion.clone() }
      const st = { k: 0 }
      tl.current?.kill()
      const t = gsap.timeline()
      if (Math.abs(h.rotation.y) > 0.01) t.to(h.rotation, { y: 0, duration: reduced ? 0.2 : 0.55, ease: 'power2.inOut' })
      t.to(st, { k: 1, duration: reduced ? 0.35 : 0.95, ease: 'power3.inOut', onUpdate: () => {
        g.position.lerpVectors(from.p, slid, st.k)
        g.position.y += Math.sin(st.k * Math.PI) * 0.05
        g.quaternion.slerpQuaternions(from.q, q0, st.k)
      } })
      t.to(g.position, { x: p0.x, y: p0.y, z: p0.z, duration: reduced ? 0.15 : 0.38, ease: 'power2.in' })
      t.add(() => {
        sfx('shelve')
        setHidden(entry.wing, entry.index, false)
        useStore.getState().set({ pulledBookId: null, pullPhase: 'idle', readerOpen: false })
      })
      tl.current = t
    }
  }), [camera, size])

  // while held/open, keep the book glued to the (gently moving) camera
  useFrame((_, dt) => {
    if (!group.current || follow.current === 'none') return
    const target = heldPose(camera, follow.current, size.width / size.height)
    const k = 1 - Math.exp(-dt * 10)
    group.current.position.lerp(target.p, k)
    group.current.quaternion.slerp(target.q, k)
  })

  if (!book || !cover) return null
  return <BookModel key={book.id} book={book} material={material} cover={cover} group={group} hinge={hinge} />
}
