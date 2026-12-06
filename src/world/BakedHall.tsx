import * as THREE from 'three'
import { Suspense, use, useLayoutEffect, useMemo, useState } from 'react'
import { useGLTF, useKTX2 } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import type { LibraryMaterials } from './materials'
import { useStore } from '../state/store'
import { whenLoaded } from '../preload'
import { prewarm } from './prewarm'
import { asset } from '../url'

/**
 * The static hall with lighting baked in Cycles (blender/bake_hall.py).
 * Every surface keeps its PBR textures (UV0) and gets a lightmap (UV1) holding the full diffuse
 * irradiance from every lamp, the moon and their bounces, with soft shadows. Real-time direct lights
 * are switched off for these surfaces (the bake already contains them); image-based reflections stay live.
 * Each bake group streams independently: until its lightmap arrives, the procedural, real-time-lit
 * version of that part of the building is shown.
 */
export interface LightmapInfo { scale: number; size: number }
export const BAKED = { glb: asset('assets/baked/hall.glb'), lm: (g: string) => asset(`assets/baked/lm_${g}.ktx2`) }

/** Must match blender/bake_hall.py: K (power scale) and the candela→watt conversion. */
const K = 100
const UNITS = (683 * Math.PI) / K
export const bakeCalibration = { value: 1.35 }

const SHELF_KEYS = new Set(['boards', 'sides', 'backs', 'trim', 'featuredBoards', 'featuredSides', 'featuredBacks', 'featuredTrim'])
export const METAL_KEYS = new Set(['brass', 'gilt'])

function patchBaked(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_fragment_begin>', '#undef RE_Direct\n#include <lights_fragment_begin>')
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(
        'vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;',
        // sqrt-encoded in the bake: square to decode
        'vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity;\n' +
        // tungsten bakes read too orange next to the live-lit books: pull part-way toward neutral
        'lightMapIrradiance = mix(vec3(dot(lightMapIrradiance, vec3(0.2126, 0.7152, 0.0722))), lightMapIrradiance, 0.62);'))
  }
  m.customProgramCacheKey = () => 'baked-v2'
}

export function useBakedManifest(): Record<string, LightmapInfo> | null {
  return useMemo(() => (window as unknown as { __bakedManifest?: Record<string, LightmapInfo> }).__bakedManifest ?? null, [])
}

function shelfMaterial(mats: LibraryMaterials, key: string) {
  const w = mats.textures.walnut, w2 = mats.textures.walnut2
  const tint: Record<string, string> = {
    boards: '#7d6858', sides: '#6f5c4e', trim: '#6a574a', backs: '#3a2f28',
    featuredBoards: '#8a7262', featuredSides: '#7c6656', featuredTrim: '#7c6656', featuredBacks: '#2a211b',
  }
  const t = key.endsWith('acks') ? w2 : w
  return new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, aoMap: t.arm, color: tint[key] ?? '#806050',
    metalness: 0, roughness: 1, normalScale: new THREE.Vector2(0.6, -0.6), envMapIntensity: 0.9,
  })
}

const allMaterials: Map<string, THREE.MeshStandardMaterial> = new Map()

/** One bake group: waits for its lightmap, then swaps itself in for the procedural geometry. */
function BakedGroup({ group, info, meshes, mats }: { group: string; info: LightmapInfo; meshes: THREE.Mesh[]; mats: LibraryMaterials }) {
  use(useMemo(() => whenLoaded(BAKED.lm(group)), [group]))
  const lm = useKTX2(BAKED.lm(group), asset('basis/')) as THREE.Texture
  const { scene, gl, camera } = useThree()
  const [warm, setWarm] = useState(false)
  useLayoutEffect(() => {
    if (!warm) return
    lm.flipY = false
    lm.colorSpace = THREE.NoColorSpace
    lm.channel = 1
    lm.minFilter = THREE.LinearMipmapLinearFilter
    lm.anisotropy = 8
    const lookup = mats as unknown as Record<string, THREE.Material>
    const cache = new Map<string, THREE.MeshStandardMaterial>()
    for (const mesh of meshes) {
      const key = (mesh.userData.bakeMat as string).split('@')[0]
      let m = cache.get(key)
      if (!m) {
        if (SHELF_KEYS.has(key)) m = shelfMaterial(mats, key)
        else if (key === 'marbleDark') { m = (mats.marble as THREE.MeshStandardMaterial).clone(); m.color = new THREE.Color('#3a3430') }
        else m = ((lookup[key] as THREE.MeshStandardMaterial) ?? mats.plaster).clone()
        m.lightMap = lm
        m.lightMapIntensity = info.scale * UNITS * bakeCalibration.value
        m.userData.lmScale = info.scale
        patchBaked(m)
        cache.set(key, m)
        allMaterials.set(`${key}@${group}`, m)
      }
      mesh.material = m
      mesh.visible = true
    }
    // hide the procedural twins of this group (metals stay live for their highlights)
    const matKey = new Map<THREE.Material, string>()
    for (const [k, v] of Object.entries(mats)) if (v instanceof THREE.Material) matKey.set(v, k)
    const hidden: THREE.Object3D[] = []
    const target = group === 'rotunda-shelves' ? null : group
    scene.getObjectByName('architecture')?.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || !target) return
      let g: string | null = null
      for (let p: THREE.Object3D | null = o; p; p = p.parent) {
        if (p.name === 'nobake' || p.name === 'occluder' || p.name.startsWith('emit:')) break
        if (p.name.startsWith('bake:')) { g = p.name.slice(5); break }
      }
      const key = matKey.get(mesh.material as THREE.Material) ?? (mesh.material as THREE.Material).name
      if (g === target && !METAL_KEYS.has(key)) { mesh.visible = false; hidden.push(mesh) }
    })
    const st = useStore.getState()
    st.set({ bakedGroups: [...st.bakedGroups.filter((x) => x !== group), group] })
    return () => {
      hidden.forEach((h) => (h.visible = true))
      meshes.forEach((m) => (m.visible = false))
      const s2 = useStore.getState()
      s2.set({ bakedGroups: s2.bakedGroups.filter((x) => x !== group) })
    }
  }, [lm, meshes, mats, info, group, scene, warm])
  // build the materials once, compile them and upload the lightmap before swapping anything in
  useLayoutEffect(() => {
    let alive = true
    lm.flipY = false; lm.colorSpace = THREE.NoColorSpace; lm.channel = 1
    const probe = meshes.slice(0, 1).map((m) => {
      const mat = (mats.plaster as THREE.MeshStandardMaterial).clone()
      mat.lightMap = lm; patchBaked(mat)
      return new THREE.Mesh(m.geometry, mat)
    })
    prewarm(gl, camera, scene, probe).then(() => { if (alive) setWarm(true) })
    return () => { alive = false }
  }, [lm, meshes, mats, gl, camera, scene])
  return null
}

export function BakedHall({ mats, manifest }: { mats: LibraryMaterials; manifest: Record<string, LightmapInfo> }) {
  const { scene: hall } = useGLTF(BAKED.glb, false, true)
  const byGroup = useMemo(() => {
    const m = new Map<string, THREE.Mesh[]>()
    hall.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const name: string = (mesh.userData.bakeMat ??= (mesh.material as THREE.Material).name) // "key@group"
      const group = name.split('@')[1]
      mesh.visible = false
      mesh.receiveShadow = false
      mesh.castShadow = name.startsWith('dome') // the dome still shadows the moonlight on the books
      if (!m.has(group)) m.set(group, [])
      m.get(group)!.push(mesh)
    })
    return m
  }, [hall])

  useLayoutEffect(() => {
    const w = window as unknown as { __mr?: Record<string, unknown> }
    if (w.__mr) w.__mr.setBakeGain = (v: number) => {
      bakeCalibration.value = v
      allMaterials.forEach((m) => { m.lightMapIntensity = (m.userData.lmScale as number) * UNITS * v })
    }
  }, [])

  return (
    <>
      <primitive object={hall} />
      {Object.entries(manifest).map(([g, info]) => byGroup.has(g) && (
        <Suspense key={g} fallback={null}>
          <BakedGroup group={g} info={info} meshes={byGroup.get(g)!} mats={mats} />
        </Suspense>
      ))}
    </>
  )
}
