import * as THREE from 'three'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { generateLibrary, type BookBatch, type BoxBatch } from './shelves'
import { makeBookGeometry, makeBookMaterial } from './bookMaterial'
import type { LibraryMaterials } from './materials'
import { useStore } from '../state/store'
import { WINGS } from './layout'

let _lib: ReturnType<typeof generateLibrary> | null = null
export const getLibrary = () => (_lib ??= generateLibrary())

export const bookGeoNear = makeBookGeometry(8)
export const bookGeoFar = makeBookGeometry(3)
/** Flat-spined box for distant shelves (~16 triangles instead of ~50). */
export const bookGeoBox = makeBookGeometry(1, 0.0001)
/** LOD switch distances (metres from the region's bounding sphere surface). */
const LOD_NEAR = 5.5, LOD_MID = 14
/** Set by the great doors: while they are shut and you stand outside them, no book is visible. */
export const doorState = { open: 0, outside: true }
/** While true (behind the loading screen) every LOD level is drawn, so the GPU driver builds all its variants up front. */
export const warmDraw = { on: false }

/** Builds the instanced attributes for a batch onto an InstancedMesh. */
export function applyBatch(mesh: THREE.InstancedMesh, batch: BookBatch) {
  mesh.instanceMatrix = new THREE.InstancedBufferAttribute(batch.matrices.slice(0, batch.count * 16), 16)
  mesh.instanceColor = new THREE.InstancedBufferAttribute(batch.colors.slice(0, batch.count * 3), 3)
  mesh.count = batch.count
  const g = mesh.geometry
  g.setAttribute('aDesign', new THREE.InstancedBufferAttribute(batch.design.slice(0, batch.count), 1))
  g.setAttribute('aMisc', new THREE.InstancedBufferAttribute(batch.misc.slice(0, batch.count * 4), 4))
  const state = new THREE.InstancedBufferAttribute(new Float32Array(batch.count * 2), 2)
  state.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('aState', state)
  mesh.computeBoundingSphere()
  mesh.computeBoundingBox()
}

/** One region of shelving in three levels of detail that share every instanced attribute. */
function BookRegion({ batch, material, nearAllowed }: { batch: BookBatch; material: THREE.Material; nearAllowed: boolean }) {
  const refs = [useRef<THREE.InstancedMesh>(null!), useRef<THREE.InstancedMesh>(null!), useRef<THREE.InstancedMesh>(null!)]
  const geos = useMemo(() => [bookGeoNear.clone(), bookGeoFar.clone(), bookGeoBox.clone()], [])
  const sphere = useMemo(() => new THREE.Sphere(), [])
  useLayoutEffect(() => {
    applyBatch(refs[0].current, batch)
    const src = refs[0].current
    for (const r of refs.slice(1)) {
      const m = r.current
      m.instanceMatrix = src.instanceMatrix
      m.instanceColor = src.instanceColor
      m.count = src.count
      for (const a of ['aDesign', 'aMisc', 'aState']) m.geometry.setAttribute(a, src.geometry.getAttribute(a))
      m.boundingSphere = src.boundingSphere
      m.boundingBox = src.boundingBox
    }
    sphere.copy(src.boundingSphere!)
  }, [batch]) // eslint-disable-line react-hooks/exhaustive-deps
  useFrame(({ camera }) => {
    if (!refs[0].current) return
    const d = Math.max(0, camera.position.distanceTo(sphere.center) - sphere.radius)
    if (warmDraw.on) { refs.forEach((r) => { r.current.visible = true; r.current.frustumCulled = false }); return }
    const hidden = doorState.outside && doorState.open < 0.02
    const lvl = d < LOD_NEAR && nearAllowed ? 0 : d < LOD_MID ? 1 : 2
    refs.forEach((r, i) => { r.current.visible = !hidden && i === lvl; r.current.frustumCulled = true })
  })
  return (
    <>
      {geos.map((g, i) => <instancedMesh key={i} ref={refs[i]} args={[g, material, batch.count]} receiveShadow frustumCulled />)}
    </>
  )
}

export function BoxInstances({ batch, material, cast = true }: { batch: BoxBatch; material: THREE.Material; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const geo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  useLayoutEffect(() => {
    batch.list.forEach((m, i) => ref.current.setMatrixAt(i, m))
    ref.current.instanceMatrix.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [batch])
  if (!batch.list.length) return null
  return <instancedMesh ref={ref} args={[geo, material, batch.list.length]} castShadow={cast} receiveShadow />
}

export function useBookMaterial(mats: LibraryMaterials, atlas: THREE.Texture) {
  return useMemo(
    () => makeBookMaterial({ atlas, detail: mats.textures.leather.map, detailNormal: mats.textures.leather.normalMap }),
    [atlas, mats],
  )
}

/** All background shelving: carcasses and thousands of instanced books. */
export function Shelving({ mats, bookMat }: { mats: LibraryMaterials; bookMat: THREE.Material }) {
  const lib = getLibrary()
  const bakedGroups = useStore((s) => s.bakedGroups)
  // the carcasses are instanced as a whole, so they switch over once every shelf group is baked
  const carcassBaked = ['rotunda-shelves', ...WINGS.map((w) => w.id)].every((g) => bakedGroups.includes(g))
  return (
    <group>
      {lib.regions.map((r) => (
        <BookRegion key={r.id} batch={r.batch} nearAllowed={r.lod === 'near'} material={bookMat} />
      ))}
      {!carcassBaked && <>
      <BoxInstances batch={lib.boxes.boards} material={mats.boards} />
      <BoxInstances batch={lib.boxes.sides} material={mats.sides} />
      <BoxInstances batch={lib.boxes.backs} material={mats.backs} cast={false} />
      <BoxInstances batch={lib.boxes.trim} material={mats.trim} />
      <BoxInstances batch={lib.featuredBoxes.boards} material={mats.featuredBoards} />
      <BoxInstances batch={lib.featuredBoxes.sides} material={mats.featuredSides} />
      <BoxInstances batch={lib.featuredBoxes.backs} material={mats.featuredBacks} cast={false} />
      <BoxInstances batch={lib.featuredBoxes.trim} material={mats.featuredTrim} />
      </>}
    </group>
  )
}
