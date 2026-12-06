import * as THREE from 'three'
import { getLibrary } from '../world/Shelving'
import type { BoxBatch } from '../world/shelves'
import { WINGS, ROTUNDA } from '../world/layout'

/**
 * Dev-only: exports the static hall (architecture + merged shelf carcasses, with world-space UVs),
 * book-sized occluder boxes and the light rig, for the Blender bake (blender/bake_hall.py).
 * Mesh names are "group|material". Groups: rotunda, vestibule, <wing id>, occluders, emitters.
 */
interface Bucket { pos: number[]; nor: number[]; uv: number[]; idx?: number[] }

function zoneGroup(x: number, z: number) {
  const r = Math.hypot(x, z)
  if (r < ROTUNDA.radius + 0.5) return 'rotunda'
  const a = Math.atan2(x, z)
  if (Math.abs(a) < 0.35) return 'vestibule'
  let best = WINGS[0].id, bd = Infinity
  for (const w of WINGS) { const d = Math.abs(Math.atan2(Math.sin(a - w.angle), Math.cos(a - w.angle))); if (d < bd) { bd = d; best = w.id } }
  return best
}

const unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed()

function addBoxes(buckets: Map<string, Bucket>, batch: BoxBatch, mat: string, scale: number, grain: 'x' | 'y') {
  const p = unitBox.attributes.position, n = unitBox.attributes.normal
  const v = new THREE.Vector3(), nn = new THREE.Vector3(), sc = new THREE.Vector3(), offs = new THREE.Vector3(), q = new THREE.Quaternion()
  const nm = new THREE.Matrix3()
  for (const m of batch.list) {
    m.decompose(offs, q, sc)
    nm.getNormalMatrix(m)
    const key = `${zoneGroup(offs.x, offs.z)}|${mat}`
    const b = buckets.get(key) ?? { pos: [], nor: [], uv: [] }
    buckets.set(key, b)
    for (let i = 0; i < p.count; i++) {
      const P = new THREE.Vector3(p.getX(i) * sc.x, p.getY(i) * sc.y, p.getZ(i) * sc.z)
      const an = new THREE.Vector3(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)))
      let u: number, w: number
      if (grain === 'x') { if (an.y > 0.5) { u = P.z; w = P.x } else if (an.x > 0.5) { u = P.y; w = P.z } else { u = P.y; w = P.x } }
      else { if (an.x > 0.5) { u = P.z; w = P.y } else if (an.y > 0.5) { u = P.x; w = P.z } else { u = P.x; w = P.y } }
      b.uv.push(u / scale + offs.x * 0.37 + offs.z * 0.11, w / scale + offs.y * 0.23)
      v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m)
      nn.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(nm).normalize()
      b.pos.push(v.x, v.y, v.z); b.nor.push(nn.x, nn.y, nn.z)
    }
  }
}

function addBookOccluders(buckets: Map<string, Bucket>) {
  const lib = getLibrary()
  const b: Bucket = { pos: [], nor: [], uv: [], idx: [] }
  const corners = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]
  const faces = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]
  const m = new THREE.Matrix4(), v = new THREE.Vector3()
  const batches = [...lib.regions.map((r) => r.batch), ...Object.values(lib.featured)]
  for (const batch of batches) {
    for (let i = 0; i < batch.count; i++) {
      m.fromArray(batch.matrices, i * 16)
      const base = b.pos.length / 3
      for (const c of corners) { v.set(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5).applyMatrix4(m); b.pos.push(v.x, v.y, v.z) }
      for (const f of faces) b.idx!.push(base + f)
    }
  }
  buckets.set('occluders|books', b)
}

function addMesh(buckets: Map<string, Bucket>, mesh: THREE.Mesh, key: string) {
  // double-sided vaults/domes are seen from below: make their normals face the room for the bake
  const inward = (mesh.material as THREE.Material).side === THREE.DoubleSide
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  const b = buckets.get(key) ?? { pos: [], nor: [], uv: [] }
  buckets.set(key, b)
  const mats: THREE.Matrix4[] = []
  if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
    const im = mesh as THREE.InstancedMesh
    for (let i = 0; i < im.count; i++) { const m = new THREE.Matrix4(); im.getMatrixAt(i, m); mats.push(m.premultiply(mesh.matrixWorld)) }
  } else mats.push(mesh.matrixWorld)
  const v = new THREE.Vector3(), nn = new THREE.Vector3(), nm = new THREE.Matrix3()
  for (const m of mats) {
    nm.getNormalMatrix(m)
    const flip = m.determinant() < 0
    for (let i0 = 0; i0 < p.count; i0 += 3) {
      let order = flip ? [0, 2, 1] : [0, 1, 2]
      let negate = false
      if (inward) {
        const A = new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i0).applyMatrix4(m)
        const B = new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i0 + order[1]).applyMatrix4(m)
        const C = new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i0 + order[2]).applyMatrix4(m)
        const gn = B.sub(A).cross(C.sub(A))
        if (gn.y > 0) { order = [order[0], order[2], order[1]]; negate = true }
      }
      for (const o of order) {
        const i = i0 + o
        v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(m)
        b.pos.push(v.x, v.y, v.z)
        if (n) { nn.fromBufferAttribute(n as THREE.BufferAttribute, i).applyMatrix3(nm).normalize(); if (negate) nn.negate(); b.nor.push(nn.x, nn.y, nn.z) } else b.nor.push(0, 1, 0)
        if (uv) b.uv.push(uv.getX(i), uv.getY(i)); else b.uv.push(0, 0)
      }
    }
  }
}

function writeGLB(buckets: Map<string, Bucket>) {
  const json: Record<string, unknown[]> & { asset: object; scene: number } = { asset: { version: '2.0', generator: 'midnight-rotunda exportHall' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] } as never
  const chunks: ArrayBuffer[] = []
  let offset = 0
  const matIndex = new Map<string, number>()
  const view = (arr: Float32Array | Uint32Array, target: number) => {
    const bytes = arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength) as ArrayBuffer
    chunks.push(bytes)
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target })
    offset += bytes.byteLength
    const pad = (4 - (offset % 4)) % 4
    if (pad) { chunks.push(new ArrayBuffer(pad)); offset += pad }
    return json.bufferViews.length - 1
  }
  const acc = (arr: Float32Array | Uint32Array, type: string, comp: number, target: number, minmax = false) => {
    const bv = view(arr, target)
    const k = type === 'VEC3' ? 3 : type === 'VEC2' ? 2 : 1
    const a: Record<string, unknown> = { bufferView: bv, componentType: comp, count: arr.length / k, type }
    if (minmax) {
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < arr.length; i += 3) for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], arr[i + j]); mx[j] = Math.max(mx[j], arr[i + j]) }
      a.min = mn; a.max = mx
    }
    json.accessors.push(a)
    return json.accessors.length - 1
  }
  for (const [key, b] of buckets) {
    if (!b.pos.length) continue
    const mat = key.split('|')[1]
    if (!matIndex.has(mat)) { json.materials.push({ name: mat }); matIndex.set(mat, json.materials.length - 1) }
    const attributes: Record<string, number> = { POSITION: acc(new Float32Array(b.pos), 'VEC3', 5126, 34962, true) }
    if (b.nor.length) attributes.NORMAL = acc(new Float32Array(b.nor), 'VEC3', 5126, 34962)
    if (b.uv.length) attributes.TEXCOORD_0 = acc(new Float32Array(b.uv), 'VEC2', 5126, 34962)
    const prim: Record<string, unknown> = { attributes, material: matIndex.get(mat) }
    if (b.idx) prim.indices = acc(new Uint32Array(b.idx), 'SCALAR', 5125, 34963)
    json.meshes.push({ name: key, primitives: [prim] })
    json.nodes.push({ name: key, mesh: json.meshes.length - 1 })
    ;(json.scenes[0] as { nodes: number[] }).nodes.push(json.nodes.length - 1)
  }
  json.buffers.push({ byteLength: offset })
  const enc = new TextEncoder().encode(JSON.stringify(json))
  const jsonLen = Math.ceil(enc.length / 4) * 4
  const jsonBuf = new Uint8Array(jsonLen).fill(0x20); jsonBuf.set(enc)
  const total = 12 + 8 + jsonLen + 8 + offset
  const out = new Uint8Array(total)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true)
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true); out.set(jsonBuf, 20)
  let o = 20 + jsonLen
  dv.setUint32(o, offset, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8
  for (const c of chunks) { out.set(new Uint8Array(c), o); o += c.byteLength }
  return out
}

export function exportHall(scene: THREE.Scene, mats: Record<string, unknown>) {
  scene.updateMatrixWorld(true)
  const matKey = new Map<THREE.Material, string>()
  for (const [k, v] of Object.entries(mats)) if (v instanceof THREE.Material) matKey.set(v, k)
  const buckets = new Map<string, Bucket>()
  const arch = scene.getObjectByName('architecture')
  if (!arch) throw new Error('architecture group not found')
  arch.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    let group: string | null = null
    for (let p: THREE.Object3D | null = o; p; p = p.parent) {
      if (p.name === 'nobake') return
      if (p.name === 'occluder') { group = 'occluders'; break }
      if (p.name.startsWith('emit:')) { group = 'emitters'; break }
      if (p.name.startsWith('bake:')) { group = p.name.slice(5); break }
    }
    if (!group) return
    const m = mesh.material as THREE.Material
    const key = matKey.get(m) ?? (m.name || 'unknown')
    addMesh(buckets, mesh, `${group}|${key}`)
  })
  const lib = getLibrary()
  addBoxes(buckets, lib.boxes.boards, 'boards', 1.4, 'x')
  addBoxes(buckets, lib.boxes.sides, 'sides', 1.4, 'y')
  addBoxes(buckets, lib.boxes.backs, 'backs', 1.6, 'y')
  addBoxes(buckets, lib.boxes.trim, 'trim', 1.2, 'x')
  addBoxes(buckets, lib.featuredBoxes.boards, 'featuredBoards', 1.4, 'x')
  addBoxes(buckets, lib.featuredBoxes.sides, 'featuredSides', 1.4, 'y')
  addBoxes(buckets, lib.featuredBoxes.backs, 'featuredBacks', 1.6, 'y')
  addBoxes(buckets, lib.featuredBoxes.trim, 'featuredTrim', 1.0, 'x')
  addBookOccluders(buckets)

  const lights: Record<string, unknown>[] = []
  scene.traverse((o) => {
    const l = o as THREE.Light
    if (!l.isLight) return
    const wp = l.getWorldPosition(new THREE.Vector3())
    const c = l.color
    const base = { name: l.name, position: wp.toArray(), color: [c.r, c.g, c.b], intensity: (l.userData.bakeIntensity as number | undefined) ?? l.intensity }
    if ((l as THREE.PointLight).isPointLight) lights.push({ type: 'point', ...base, distance: (l as THREE.PointLight).distance })
    else if ((l as THREE.SpotLight).isSpotLight) {
      const s = l as THREE.SpotLight
      lights.push({ type: 'spot', ...base, angle: s.angle, penumbra: s.penumbra, target: s.target.getWorldPosition(new THREE.Vector3()).toArray() })
    } else if ((l as THREE.DirectionalLight).isDirectionalLight) {
      const d = l as THREE.DirectionalLight
      lights.push({ type: 'directional', ...base, target: d.target.getWorldPosition(new THREE.Vector3()).toArray() })
    } else if ((l as THREE.HemisphereLight).isHemisphereLight) lights.push({ type: 'hemisphere', ...base })
  })
  const stats = [...buckets].map(([k, b]) => `${k}:${(b.idx ? b.idx.length : b.pos.length / 3) / 3 | 0}`)
  return { glb: writeGLB(buckets), lights, stats }
}
