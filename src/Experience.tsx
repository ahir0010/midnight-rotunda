import * as THREE from 'three'
import { Suspense, use, useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Environment, PerformanceMonitor } from '@react-three/drei'
import { useLibraryMaterials } from './world/materials'
import { Architecture } from './world/Architecture'
import { Shelving, useBookMaterial, warmDraw } from './world/Shelving'
import { Props } from './world/Props'
import { Lights } from './world/Lights'
import { Atmosphere } from './world/Atmosphere'
import { buildSpineAtlas } from './world/spineAtlas'
import { FeaturedShelves } from './interaction/FeaturedShelves'
import { PulledBook, makeWarmBook } from './interaction/PulledBook'
import { CameraRig } from './camera/CameraRig'
import { PostStack } from './fx/PostStack'
import { useStore, type Quality } from './state/store'
import { whenBackgroundLoaded } from './preload'
import { installDevHooks } from './devhooks'
import { BakedHall, useBakedManifest } from './world/BakedHall'
import { prewarm } from './world/prewarm'
import { disposeCover, warmCoverPipelines, type CoverSet } from './world/covers'
import { BOOKS } from './content'
import { asset } from './url'

const atlasPromise = buildSpineAtlas()

/** Holds its children hidden until their shaders are compiled and textures uploaded. */
function WarmGroup({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null!)
  const { gl, camera, scene } = useThree()
  useEffect(() => {
    let alive = true
    prewarm(gl, camera, scene, [ref.current]).then(() => { if (alive) ref.current.visible = true })
    return () => { alive = false }
  }, [gl, camera, scene])
  return <group ref={ref} visible={false}>{children}</group>
}

/** Marks the scene ready once shaders are compiled and a few frames have been drawn. */
function ReadySignal() {
  const { gl, scene, camera, size } = useThree()
  useEffect(() => installDevHooks(camera, size, scene, gl), [camera, size, scene, gl])
  // per-frame renderer stats across all post-processing passes (reset once per frame, here)
  useEffect(() => { gl.info.autoReset = false }, [gl])
  useFrame(() => gl.info.reset())
  const frames = useRef(0)
  useEffect(() => { gl.compile(scene, camera) }, [gl, scene, camera])
  // the first view needs the rotunda and vestibule bakes (the wings stream in afterwards)
  const manifest = (window as unknown as { __bakedManifest?: Record<string, unknown> }).__bakedManifest
  const need = manifest ? ['rotunda', 'rotunda-shelves', 'vestibule'].filter((g) => g in manifest) : []
  const bakedGroups = useStore((s) => s.bakedGroups)
  const bakesIn = need.every((g) => bakedGroups.includes(g))
  // compile every shader and upload every texture before the curtain lifts (including things that are
  // hidden or off-screen at the doors, which would otherwise compile mid-walk)
  const [warm, setWarm] = useState(false)
  useEffect(() => {
    if (!bakesIn) return
    let alive = true
    // ...and a sample book cover: its canvas pipelines (else the first hover stalls ~140 ms) and its 3D
    // materials, drawn by a stand-in book well out of sight (else the first book taken down stalls ~640 ms)
    const sample = BOOKS[0]
    let warmBook: ReturnType<typeof makeWarmBook> | null = null
    let warmCover: CoverSet | null = null
    ;(sample ? warmCoverPipelines(sample) : Promise.resolve(null)).then((cover) => {
      if (cover && sample && alive) {
        warmCover = cover
        warmBook = makeWarmBook(cover, sample)
        warmBook.group.position.set(0, -60, 0)
        scene.add(warmBook.group)
      }
      return prewarm(gl, camera, scene, [scene])
    }).then(() => {
      if (!alive) return
      // then really draw everything once (no culling): ANGLE/D3D builds vertex-layout variants at first draw
      const culled: THREE.Object3D[] = []
      scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.frustumCulled) { o.frustumCulled = false; culled.push(o) } })
      warmDraw.on = true
      let n = 0
      const step = () => {
        if (++n < 4) { requestAnimationFrame(step); return }
        warmDraw.on = false
        culled.forEach((o) => (o.frustumCulled = true))
        if (warmBook) { scene.remove(warmBook.group); warmBook.dispose(); warmBook = null }
        if (warmCover) { disposeCover(warmCover); warmCover = null }
        if (alive) { frames.current = 0; setWarm(true) }
      }
      requestAnimationFrame(step)
    })
    return () => { alive = false }
  }, [bakesIn, gl, scene, camera])
  useFrame(() => {
    if (!bakesIn || !warm) return
    frames.current++
    if (frames.current === 4 && !useStore.getState().ready) { useStore.getState().set({ ready: true }) }
  })
  return null
}

function World() {
  const mats = useLibraryMaterials()
  const atlas = use(atlasPromise)
  const bookMat = useBookMaterial(mats, atlas)
  const baked = useBakedManifest()
  if (import.meta.env.DEV) (window as unknown as { __mr: Record<string, unknown> }).__mr.mats = mats
  const [propsOn, setPropsOn] = useState(false)
  // props stream in after first view
  useEffect(() => { whenBackgroundLoaded().then(() => setPropsOn(true)) }, [])
  return (
    <>
      <Architecture mats={mats} />
      {baked && <BakedHall mats={mats} manifest={baked} />}
      <Shelving mats={mats} bookMat={bookMat} />
      <FeaturedShelves material={bookMat} />
      <PulledBook material={bookMat} />
      <Lights mats={mats} />
      {propsOn && <Suspense fallback={null}><WarmGroup><Props mats={mats} /></WarmGroup></Suspense>}
      <ReadySignal />
    </>
  )
}

const ORDER: Quality[] = ['low', 'medium', 'high']

function AutoQuality() {
  const auto = useStore((s) => s.autoQuality)
  const step = (dir: 1 | -1) => {
    const s = useStore.getState()
    if (!s.autoQuality || !s.ready) return
    const i = ORDER.indexOf(s.quality)
    const n = ORDER[Math.min(2, Math.max(0, i + dir))]
    if (n !== s.quality) s.set({ quality: n })
  }
  if (!auto) return null
  return <PerformanceMonitor ms={400} iterations={8} threshold={0.75} bounds={(refresh) => (refresh > 90 ? [65, 160] : [50, 200])} /* target: steady 70-100+ fps; only step down if it stays under ~65 */ onDecline={() => step(-1)} onIncline={() => step(1)} flipflops={4} />
}

/**
 * While the reader is open the hall sits still behind it, so stop rendering it: the last frame stays
 * on screen and the reader (and its page curl) gets the whole GPU. 'demand' rather than 'never', so a
 * resize still redraws it. Resumes the moment the book is closed, keeping the clock's elapsed time so
 * time-driven shaders (dust, flicker) carry on where they were.
 */
function PauseBehindReader() {
  const open = useStore((s) => s.readerOpen)
  const setFrameloop = useThree((s) => s.setFrameloop)
  const get = useThree((s) => s.get)
  useEffect(() => {
    if (!open) return
    // wait until the reader has faded in (.reader opacity transition is 0.6 s)
    const t = window.setTimeout(() => {
      const kept = get().clock.elapsedTime
      setFrameloop('demand')
      get().clock.elapsedTime = kept
    }, 700)
    return () => {
      window.clearTimeout(t)
      if (get().frameloop === 'always') return
      const kept = get().clock.elapsedTime
      setFrameloop('always')
      get().clock.elapsedTime = kept
    }
  }, [open, setFrameloop, get])
  return null
}

export function Experience() {
  const { scene } = useThree()
  useEffect(() => {
    scene.fog = new THREE.FogExp2('#0a0806', 0.0105)
    scene.background = new THREE.Color('#050404')
  }, [scene])
  return (
    <>
      <CameraRig />
      <AutoQuality />
      <PauseBehindReader />
      <Suspense fallback={null}>
        <Environment files={asset('assets/hdri/reading_room_2k.hdr')} environmentIntensity={0.1} environmentRotation={[0, 1.2, 0]} />
        <World />
        <Atmosphere />
        <PostStack />
      </Suspense>
    </>
  )
}
