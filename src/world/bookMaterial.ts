import * as THREE from 'three'
import { ATLAS } from './spineAtlas'

/**
 * Unit book (1 × 1 × 1) centred on the origin: x = thickness, y = height, z = depth.
 * The spine is the +z face and is rounded. Attribute `aFace`: 0 boards, 1 spine, 2 head/tail (page block), 3 fore-edge.
 */
export function makeBookGeometry(arcSegments = 8, bulge = 0.07) {
  const zs = 0.5 - bulge
  type P = { x: number; z: number; nx: number; nz: number; u: number; face: number }
  // walk the outline: fore-edge (back), right board, spine arc, left board
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], face: number[] = []
  const quad = (a: P, b: P, smooth: boolean) => {
    const v = [
      [a.x, -0.5, a.z, a], [b.x, -0.5, b.z, b], [b.x, 0.5, b.z, b], [a.x, 0.5, a.z, a],
    ] as const
    const flat = new THREE.Vector3(b.z - a.z, 0, -(b.x - a.x)).normalize()
    const ids = [0, 1, 2, 0, 2, 3]
    // choose winding so the geometric normal points outward
    const e1 = new THREE.Vector3(b.x - a.x, 0, b.z - a.z), e2 = new THREE.Vector3(0, 1, 0)
    const gn = new THREE.Vector3().crossVectors(e1, e2)
    const centroidOut = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2 - 0.0)
    const outward = smooth ? new THREE.Vector3(a.nx + b.nx, 0, a.nz + b.nz) : flat.dot(centroidOut) >= 0 ? flat : flat.clone().negate()
    const order = gn.dot(outward) >= 0 ? ids : [0, 2, 1, 0, 3, 2]
    for (const k of order) {
      const [x, y, z, p] = v[k]
      pos.push(x, y, z)
      if (smooth) nor.push(p.nx, 0, p.nz)
      else nor.push(outward.x, 0, outward.z)
      uv.push(p.u, y + 0.5)
      face.push(p.face)
    }
  }
  const A: P = { x: 0.5, z: -0.5, nx: 0, nz: -1, u: 0, face: 3 }
  const B: P = { x: -0.5, z: -0.5, nx: 0, nz: -1, u: 1, face: 3 }
  quad(A, B, false) // fore-edge
  quad({ ...B, face: 0 }, { x: -0.5, z: zs, nx: -1, nz: 0, u: 0, face: 0 }, false) // left board
  quad({ x: 0.5, z: zs, nx: 1, nz: 0, u: 1, face: 0 }, { ...A, face: 0 }, false) // right board
  // spine arc from left (θ = π) to right (θ = 0)
  const arc: P[] = []
  for (let i = 0; i <= arcSegments; i++) {
    const th = Math.PI * (1 - i / arcSegments)
    const x = 0.5 * Math.cos(th), z = zs + bulge * Math.sin(th)
    const n = bulge < 0.001 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(Math.cos(th) / 0.5, 0, Math.sin(th) / bulge * 0.35 + 0.65).normalize()
    arc.push({ x, z, nx: n.x, nz: n.z, u: i / arcSegments, face: 1 })
  }
  for (let i = 0; i < arcSegments; i++) quad(arc[i], arc[i + 1], true)
  // caps
  const outline = [A, B, { x: -0.5, z: zs }, ...arc.map((p) => ({ x: p.x, z: p.z })), { x: 0.5, z: zs }]
  for (const y of [0.5, -0.5]) {
    for (let i = 0; i < outline.length; i++) {
      const p = outline[i], q = outline[(i + 1) % outline.length]
      const tri = y > 0 ? [[0, 0], [q.x, q.z], [p.x, p.z]] : [[0, 0], [p.x, p.z], [q.x, q.z]]
      // check winding vs +y/-y
      const e1 = new THREE.Vector3(tri[1][0] - tri[0][0], 0, tri[1][1] - tri[0][1])
      const e2 = new THREE.Vector3(tri[2][0] - tri[0][0], 0, tri[2][1] - tri[0][1])
      const n = new THREE.Vector3().crossVectors(e1, e2)
      const ordered = Math.sign(n.y) === Math.sign(y) ? tri : [tri[0], tri[2], tri[1]]
      for (const [x, z] of ordered) { pos.push(x, y, z); nor.push(0, Math.sign(y), 0); uv.push(x + 0.5, z + 0.5); face.push(2) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 1))
  g.computeBoundingSphere()
  return g
}

export interface BookMaterialOpts {
  atlas: THREE.Texture
  detail: THREE.Texture // leather/cloth detail (diffuse, used as luminance)
  detailNormal: THREE.Texture
  env?: number
}

/** Standard PBR with the spine/foil/paper logic injected. Shared by every instanced book mesh. */
export function makeBookMaterial({ atlas, detail, detailNormal }: BookMaterialOpts) {
  // low env reflections: gold foil otherwise mirrors the HDRI's bright windows as speckles
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, envMapIntensity: 0.15 })
  const uniforms = {
    uAtlas: { value: atlas },
    uDetail: { value: detail },
    uDetailN: { value: detailNormal },
    uFoil: { value: new THREE.Color('#d6a94e') },
    uBump: { value: 0.9 },
    uGrid: { value: new THREE.Vector2(ATLAS.cols, ATLAS.rows) },
  }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aDesign; attribute vec4 aMisc; attribute vec2 aState; attribute float aFace;
varying vec2 vSpineUv; varying float vFace; varying vec3 vLocal; varying vec3 vScale; varying vec4 vMisc; varying float vHover; varying float vDesign;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vLocal = position; vSpineUv = uv; vFace = aFace; vMisc = aMisc; vHover = aState.x; vDesign = aDesign;
// hover lift: out of the row (local +z) and a touch up, in metres
transformed.z += aState.x * 0.045 / vScale.z;
transformed.y += aState.x * 0.008 / vScale.y;
transformed *= (1.0 - aState.y);`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uAtlas; uniform sampler2D uDetail; uniform sampler2D uDetailN; uniform vec3 uFoil; uniform float uBump; uniform vec2 uGrid;
varying vec2 vSpineUv; varying float vFace; varying vec3 vLocal; varying vec3 vScale; varying vec4 vMisc; varying float vHover; varying float vDesign;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 cover = diffuseColor.rgb;
float isCloth = vMisc.y;
float seed = vMisc.z;
// physical coordinates on the book surface (metres)
vec3 P = vLocal * vScale;
// detail texture (leather grain or cloth weave)
vec2 duv = (vFace < 0.5 ? P.zy : P.xy) * (isCloth > 0.5 ? 5.5 : 3.0) + seed * 17.0;
float det = dot(texture2D(uDetail, duv).rgb, vec3(0.333));
float detC = det - 0.45;
float foil = 0.0, label = 0.0, lum = 0.8, paper = 0.0;
float face = floor(vFace + 0.5);
if (face == 1.0) {
  vec2 cell = vec2(mod(vDesign, uGrid.x), floor(vDesign / uGrid.x));
  vec2 auv = (cell + vec2(clamp(vSpineUv.x, 0.004, 0.996), 1.0 - clamp(vSpineUv.y, 0.002, 0.998))) / uGrid;
  vec3 a = texture2D(uAtlas, auv).rgb;
  lum = a.r; foil = a.g; label = a.b;
} else if (face == 2.0) {
  // head/tail: page block inside a thin board rim
  float rimX = 0.5 - 0.0028 / vScale.x;
  float rimZ = 0.5 - 0.004 / vScale.z;
  float inside = step(abs(vLocal.x), rimX) * step(vLocal.z, rimZ - 0.07) * step(-0.5 + 0.003 / vScale.z, vLocal.z);
  paper = inside;
} else if (face == 3.0) {
  float rimX = 0.5 - 0.0028 / vScale.x;
  paper = step(abs(vLocal.x), rimX) * step(abs(vLocal.y), 0.5 - 0.004 / vScale.y);
}
// cover colour with grain; leather is a bit glossier and darker in the pores
vec3 col = cover * (lum / 0.8) * (1.0 + detC * (isCloth > 0.5 ? 0.35 : 0.55));
// worn label panels: black or oxblood leather
vec3 labelCol = seed > 0.55 ? vec3(0.018, 0.014, 0.012) : vec3(0.16, 0.035, 0.022);
col = mix(col, labelCol * (0.9 + detC * 0.5), label * 0.92);
// gold foil, tarnished per book
vec3 foilCol = uFoil * mix(0.55, 1.0, fract(seed * 7.13)) * (0.85 + detC * 0.3);
col = mix(col, foilCol, foil);
// page block: warm, uneven paper with faint leaf lines
float leaves = 0.5 + 0.5 * sin((face == 2.0 ? P.x : P.y) * 2600.0 + hash12(floor(P.xz * 400.0)) * 2.0);
vec3 paperCol = mix(vec3(0.52, 0.44, 0.32), vec3(0.62, 0.55, 0.42), leaves * 0.5 + seed * 0.3) * (0.82 + 0.18 * hash12(floor(P.zy * 90.0)));
col = mix(col, paperCol, paper);
// baked shelf occlusion: contact at the foot, the shelf above, and recessed books
float hy = vLocal.y + 0.5;
float occ = vMisc.x * mix(0.55, 1.0, smoothstep(0.0, 0.08, hy)) * (1.0 - 0.28 * smoothstep(0.75, 1.0, hy));
occ *= face == 3.0 ? 0.35 : 1.0;
col *= occ;
// hover: desaturate to grey
float g = dot(col, vec3(0.2126, 0.7152, 0.0722));
col = mix(col, vec3(g) * 1.05 + 0.006, vHover);
diffuseColor.rgb = col;
float bookFoil = foil * (1.0 - vHover * 0.8);
float bookHeight = det * 0.18 * (1.0 - paper) - foil * 0.9 - label * 0.15 + (1.0 - lum / 0.8) * 0.6;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(isCloth > 0.5 ? 0.86 : 0.52 + detC * 0.4, 0.48, bookFoil);
roughnessFactor = mix(roughnessFactor, 0.9, paper);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = bookFoil * 0.95;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
// books sit deep in dark shelving: they should not mirror the sky. Occlude environment reflections,
// strongly on the boards and paper (mostly hidden between neighbours), less on the spine.
{
  float specOcc = (face == 1.0 ? 0.55 : 0.12) * vMisc.x;
  reflectedLight.indirectSpecular *= mix(specOcc, 1.0, bookFoil * 0.6);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
  float dhx = dFdx(bookHeight), dhy = dFdy(bookHeight);
  vec3 R1 = cross(dpdy, normal), R2 = cross(normal, dpdx);
  float det2 = dot(dpdx, R1);
  vec3 grad = sign(det2) * (dhx * R1 + dhy * R2);
  normal = normalize(abs(det2) * normal - grad * uBump * 0.004);
}`)
  }
  m.customProgramCacheKey = () => 'book-v2'
  return m
}
