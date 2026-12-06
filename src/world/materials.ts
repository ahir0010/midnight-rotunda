import * as THREE from 'three'
import { useKTX2 } from '@react-three/drei'
import { useMemo } from 'react'
import { asset } from '../url'

export const TEX = (id: string, map: 'diff' | 'nor' | 'arm') => asset(`assets/textures/${id}/${map}.ktx2`)
export const BASIS = asset('basis/')

export const CRITICAL_TEXTURES = [
  'smoked_walnut_veneer', 'black_walnut_veneer_01', 'marble_01', 'marble_tiles', 'plastered_wall', 'white_plaster_02',
  'brown_leather', 'herringbone_parquet', 'metal_plate',
]

function prep(t: THREE.Texture, srgb: boolean) {
  // KTX2 (UASTC) textures carry their own mip chain and are not flipped
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 16
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.needsUpdate = true
  return t
}

function usePBR(id: string) {
  const [map, normalMap, arm] = useKTX2([TEX(id, 'diff'), TEX(id, 'nor'), TEX(id, 'arm')], BASIS) as THREE.Texture[]
  return useMemo(() => ({ map: prep(map, true), normalMap: prep(normalMap, false), arm: prep(arm, false) }), [map, normalMap, arm])
}

/**
 * World-space UVs on instanced unit boxes: texel density stays constant whatever the box size.
 * grain: which local axis the wood grain follows (texture v runs along it).
 */
export function worldBoxUV(m: THREE.MeshStandardMaterial, opts: { scale: number; grain: 'x' | 'y' }) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
{
  vec3 sc = vec3(1.0);
  vec3 offs = vec3(0.0);
  #ifdef USE_INSTANCING
  sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  offs = instanceMatrix[3].xyz;
  #endif
  vec3 P = position * sc;
  vec3 an = abs(normal);
  vec2 wuv = an.x > 0.5 ? P.zy : an.y > 0.5 ? P.xz : P.xy;
  ${opts.grain === 'x' ? 'wuv = an.y > 0.5 ? P.zx : (an.x > 0.5 ? P.yz : P.yx);' : ''}
  wuv = wuv / ${opts.scale.toFixed(3)} + vec2(offs.x * 0.37 + offs.z * 0.11, offs.y * 0.23);
  #ifdef USE_MAP
  vMapUv = wuv;
  #endif
  #ifdef USE_NORMALMAP
  vNormalMapUv = wuv;
  #endif
  #ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv = wuv;
  #endif
  #ifdef USE_METALNESSMAP
  vMetalnessMapUv = wuv;
  #endif
  #ifdef USE_AOMAP
  vAoMapUv = wuv;
  #endif
}`)
  }
  m.customProgramCacheKey = () => `wbox-${opts.grain}-${opts.scale}`
  return m
}

/** Planar/cylindrical UVs computed from world positions (call after baking transforms into the geometry). */
export function setWorldUV(g: THREE.BufferGeometry, mode: 'xz' | 'cyl' | 'box' | 'dome', scale = 1, center = new THREE.Vector3()) {
  const p = g.attributes.position as THREE.BufferAttribute
  const n = g.attributes.normal as THREE.BufferAttribute
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - center.x, y = p.getY(i) - center.y, z = p.getZ(i) - center.z
    let u = 0, v = 0
    if (mode === 'xz') { u = x; v = z }
    else if (mode === 'cyl') { const r = Math.hypot(x, z); u = Math.atan2(x, z) * r; v = y }
    else if (mode === 'dome') { const r = Math.hypot(x, z); const a = Math.atan2(x, z); u = a * 4; v = Math.atan2(y, r) * 4; void r }
    else {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
      if (ay >= ax && ay >= az) { u = x; v = z } else if (ax >= az) { u = z; v = y } else { u = x; v = y }
    }
    uv[i * 2] = u / scale
    uv[i * 2 + 1] = v / scale
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

export function useLibraryMaterials() {
  const walnut = usePBR('smoked_walnut_veneer')
  const walnut2 = usePBR('black_walnut_veneer_01')
  const marble = usePBR('marble_01')
  const tiles = usePBR('marble_tiles')
  const plaster = usePBR('plastered_wall')
  const plaster2 = usePBR('white_plaster_02')
  const parquet = usePBR('herringbone_parquet')
  const metal = usePBR('metal_plate')
  const leather = usePBR('brown_leather')

  return useMemo(() => {
    const std = (t: { map: THREE.Texture; normalMap: THREE.Texture; arm: THREE.Texture }, o: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, metalnessMap: t.arm, aoMap: t.arm, metalness: 1, roughness: 1, ...o })
      m.normalScale.y *= -1 // KTX2 textures are not flipped: mirror the green channel
      return m
    }
    const shelfWood = (grain: 'x' | 'y', tint = '#ffffff', scale = 1.4) =>
      worldBoxUV(std(walnut, { color: tint, metalness: 0, normalScale: new THREE.Vector2(0.6, 0.6), envMapIntensity: 0.9 }), { scale, grain })
    const brass = new THREE.MeshStandardMaterial({
      color: '#c9a25a', metalness: 1, roughness: 0.32, roughnessMap: metal.arm, normalMap: metal.normalMap,
      normalScale: new THREE.Vector2(0.15, -0.15), envMapIntensity: 1.4,
    })
    const gilt = new THREE.MeshStandardMaterial({ color: '#b98c3e', metalness: 1, roughness: 0.38, envMapIntensity: 1.3 })
    return {
      textures: { walnut, walnut2, marble, tiles, plaster, plaster2, parquet, metal, leather },
      boards: shelfWood('x', '#8f6c55'),
      sides: shelfWood('y', '#7f5f4a'),
      backs: worldBoxUV(std(walnut2, { metalness: 0, color: '#3a2c22', normalScale: new THREE.Vector2(0.4, 0.4) }), { scale: 1.6, grain: 'y' }),
      trim: shelfWood('x', '#7a5a45', 1.2),
      featuredBoards: shelfWood('x', '#9c7760'),
      featuredSides: shelfWood('y', '#8d6a54'),
      featuredBacks: worldBoxUV(std(walnut2, { metalness: 0, color: '#2a1d16' }), { scale: 1.6, grain: 'y' }),
      featuredTrim: shelfWood('x', '#8d6a54', 1.0),
      wood: std(walnut, { metalness: 0, color: '#6f6152' }),
      woodDark: std(walnut2, { metalness: 0, color: '#8a6a55' }),
      marble: std(marble, { metalness: 0, color: '#d8d2c8', roughness: 0.8, envMapIntensity: 1.2 }),
      tiles: std(tiles, { metalness: 0, color: '#b8ad9e', envMapIntensity: 1.1 }),
      plaster: std(plaster, { metalness: 0, color: '#9c9282' }),
      dome: std(plaster2, { metalness: 0, color: '#8f897f', side: THREE.DoubleSide }),
      parquet: std(parquet, { metalness: 0, color: '#8f735e', envMapIntensity: 1.0 }),
      leatherTop: std(leather, { metalness: 0, color: '#3d5a3a' }),
      brass,
      gilt,
    }
  }, [walnut, walnut2, marble, tiles, plaster, plaster2, parquet, metal, leather])
}
export type LibraryMaterials = ReturnType<typeof useLibraryMaterials>
