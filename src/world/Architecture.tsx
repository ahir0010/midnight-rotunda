import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ROTUNDA, WING, WINGS, WING_END, VESTIBULE, OPENING_ANGLES, ARCH_ANGLES, SEALED_ANGLES, featuredFaceR } from './layout'
import { setWorldUV, type LibraryMaterials } from './materials'
import { doorState } from './Shelving'

const V2 = (x: number, y: number) => new THREE.Vector2(x, y)
/** Springing height of the ground-floor arches (crown stays under the first balcony). */
const SPRING = 2.72

function lathe(profile: [number, number][], segs = 160, uvScale = 1.5) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => V2(r, y)), segs)
  return setWorldUV(g, 'cyl', uvScale)
}
function boxAt(w: number, h: number, d: number, x: number, y: number, z: number, uv = 1.2) {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return setWorldUV(g, 'box', uv)
}
/** Flat wall with an arched opening, in local XY, extruded toward +z by depth. */
function archWall(w: number, h: number, holeW: number, springY: number, depth: number, uv = 1.5) {
  const s = new THREE.Shape()
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.lineTo(-w / 2, 0)
  const hole = new THREE.Path()
  hole.moveTo(-holeW / 2, 0)
  hole.lineTo(-holeW / 2, springY)
  hole.absarc(0, springY, holeW / 2, Math.PI, 0, true)
  hole.lineTo(holeW / 2, 0)
  hole.lineTo(-holeW / 2, 0)
  s.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 48 })
  return setWorldUV(g, 'box', uv)
}

// ---------------------------------------------------------------- Rotunda
function RotundaFloor({ mats }: { mats: LibraryMaterials }) {
  const { inner, ring, inlays } = useMemo(() => {
    const inner = setWorldUV(new THREE.CircleGeometry(4.6, 128).rotateX(-Math.PI / 2), 'xz', 3.2)
    const ring = setWorldUV(new THREE.RingGeometry(4.6, ROTUNDA.radius + 0.6, 192, 4).rotateX(-Math.PI / 2), 'xz', 2.4)
    // brass inlay: rings + a sixteen-point compass rose
    const parts: THREE.BufferGeometry[] = []
    for (const r of [1.9, 4.6, 8.4, 12.2]) parts.push(new THREE.RingGeometry(r - 0.025, r + 0.025, 256).rotateX(-Math.PI / 2))
    const star = new THREE.Shape()
    const n = 16
    for (let i = 0; i <= n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2
      const r = i % 2 ? 0.55 : i % 4 === 0 ? 4.3 : 2.6
      const p = [Math.sin(a) * r, Math.cos(a) * r] as const
      if (i === 0) star.moveTo(...p); else star.lineTo(...p)
    }
    const starOutline = new THREE.ShapeGeometry(star)
    // keep only a thin outline of the star: inset copy subtracted visually by a marble disc above
    parts.push(starOutline.rotateX(-Math.PI / 2))
    const inlays = mergeGeometries(parts.map((p) => p.toNonIndexed()))!
    inlays.translate(0, 0.002, 0)
    return { inner, ring, inlays }
  }, [])
  const starFill = useMemo(() => {
    // dark marble fill of the star, slightly smaller, so the brass reads as a border
    const n = 16
    const s = new THREE.Shape()
    for (let i = 0; i <= n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2
      const r = i % 2 ? 0.5 : i % 4 === 0 ? 4.2 : 2.52
      const p = [Math.sin(a) * r, Math.cos(a) * r] as const
      if (i === 0) s.moveTo(...p); else s.lineTo(...p)
    }
    return setWorldUV(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, 0.004, 0), 'xz', 2.2)
  }, [])
  const darkMarble = useMemo(() => {
    const m = mats.marble.clone()
    m.color = new THREE.Color('#3a3430')
    m.name = 'marbleDark'
    return m
  }, [mats])
  return (
    <group>
      <mesh geometry={inner} material={mats.marble} receiveShadow />
      <mesh geometry={ring} material={mats.tiles} receiveShadow />
      <mesh geometry={inlays} material={mats.brass} receiveShadow />
      <mesh geometry={starFill} material={darkMarble} receiveShadow />
    </group>
  )
}

function RotundaShell({ mats }: { mats: LibraryMaterials }) {
  const R = ROTUNDA.radius
  const geos = useMemo(() => {
    // wall behind the shelving, facing inward; the ground tier is cut away at the five openings
    const backParts: THREE.BufferGeometry[] = []
    const upper = new THREE.LatheGeometry([V2(R + 0.45, ROTUNDA.cornice + 0.1), V2(R + 0.45, ROTUNDA.openingHeight)], 180)
    backParts.push(upper)
    const open = ROTUNDA.openingHalfAngle
    const sorted = [...OPENING_ANGLES].map((a) => (a + Math.PI * 4) % (Math.PI * 2)).sort((x, y) => x - y)
    sorted.forEach((a, i) => {
      const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + Math.PI * 2
      const start = a + open, len = next - open - start
      backParts.push(new THREE.LatheGeometry([V2(R + 0.45, ROTUNDA.openingHeight), V2(R + 0.45, 0)], 36, start, len))
    })
    const back = setWorldUV(mergeGeometries(backParts.map((g) => g.toNonIndexed()))!, 'cyl', 2)
    const slabs = ROTUNDA.balconies.map((b) =>
      lathe([
        [R + 0.45, b + 0.25], [ROTUNDA.balconyInner + 0.05, b + 0.25], [ROTUNDA.balconyInner, b + 0.22],
        [ROTUNDA.balconyInner - 0.05, b + 0.19], [ROTUNDA.balconyInner - 0.05, b + 0.08],
        [ROTUNDA.balconyInner, b + 0.03], [ROTUNDA.balconyInner + 0.06, b], [R + 0.45, b],
      ], 200, 1.4),
    )
    const cornice = lathe([
      [R + 0.45, ROTUNDA.cornice], [R - 0.05, ROTUNDA.cornice], [R - 0.15, ROTUNDA.cornice + 0.12],
      [R - 0.42, ROTUNDA.cornice + 0.3], [R - 0.42, ROTUNDA.cornice + 0.52], [R - 0.3, ROTUNDA.cornice + 0.62],
      [R - 0.55, ROTUNDA.cornice + 0.82], [R - 0.55, ROTUNDA.cornice + 0.95], [R - 0.05, ROTUNDA.domeBase - 0.02],
      [ROTUNDA.domeRadius + 0.3, ROTUNDA.domeBase],
    ], 200, 1.2)
    // dome: from the springing line up to the oculus
    const Rd = ROTUNDA.domeRadius
    const phiMax = Math.acos(ROTUNDA.oculus / Rd)
    const dp: [number, number][] = []
    for (let i = 0; i <= 48; i++) { const p = (i / 48) * phiMax; dp.push([Rd * Math.cos(p), ROTUNDA.domeBase + Rd * Math.sin(p)]) }
    const dome = new THREE.LatheGeometry(dp.reverse().map(([r, y]) => V2(r, y)), 192)
    setWorldUV(dome, 'dome', 1)
    // coffer ribs: parallels and meridians, slightly proud of the dome surface
    const ribs: THREE.BufferGeometry[] = []
    const lats = [0.02, 0.2, 0.38, 0.56, 0.74, 0.9].map((f) => f * phiMax)
    for (const p of lats) {
      const t = new THREE.TorusGeometry(Rd * Math.cos(p) - 0.06, 0.11, 10, 192)
      t.rotateX(Math.PI / 2).translate(0, ROTUNDA.domeBase + Rd * Math.sin(p) - 0.04, 0)
      ribs.push(t)
    }
    const meridians = 24
    for (let k = 0; k < meridians; k++) {
      const th = (k / meridians) * Math.PI * 2
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 32; i++) {
        const p = (i / 32) * phiMax
        const r = Rd * Math.cos(p) - 0.08
        pts.push(new THREE.Vector3(Math.sin(th) * r, ROTUNDA.domeBase + Rd * Math.sin(p) - 0.06, Math.cos(th) * r))
      }
      ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.1, 8, false))
    }
    const ribGeo = setWorldUV(mergeGeometries(ribs.map((g) => g.toNonIndexed()))!, 'box', 1)
    // gilt rosettes in the coffer centres
    const ros: THREE.BufferGeometry[] = []
    for (let li = 0; li < lats.length - 1; li++) {
      const p = (lats[li] + lats[li + 1]) / 2
      const r = Rd * Math.cos(p) - 0.1
      for (let k = 0; k < meridians; k++) {
        const th = ((k + 0.5) / meridians) * Math.PI * 2
        const s = new THREE.SphereGeometry(0.16 * (1 - li * 0.12), 12, 8)
        s.scale(1, 1, 0.45)
        s.lookAt(new THREE.Vector3(-Math.sin(th), 0, -Math.cos(th)))
        s.translate(Math.sin(th) * r, ROTUNDA.domeBase + Rd * Math.sin(p), Math.cos(th) * r)
        ros.push(s.toNonIndexed())
      }
    }
    const rosettes = mergeGeometries(ros)!
    const oculusTop = ROTUNDA.domeBase + Rd * Math.sin(phiMax)
    const collar = lathe([[ROTUNDA.oculus, oculusTop - 0.1], [ROTUNDA.oculus - 0.15, oculusTop + 0.05], [ROTUNDA.oculus - 0.15, oculusTop + 0.9], [ROTUNDA.oculus + 0.6, oculusTop + 0.9]], 96, 1)
    return { back, slabs, cornice, dome, ribGeo, rosettes, oculusTop, collar }
  }, [R])
  return (
    <group>
      <mesh geometry={geos.back} material={mats.woodDark} receiveShadow />
      {geos.slabs.map((g, i) => <mesh key={i} geometry={g} material={mats.wood} castShadow receiveShadow />)}
      <mesh geometry={geos.cornice} material={mats.plaster} castShadow receiveShadow />
      <mesh geometry={geos.dome} material={mats.dome} castShadow receiveShadow />
      <mesh geometry={geos.ribGeo} material={mats.plaster} castShadow receiveShadow />
      <mesh geometry={geos.rosettes} material={mats.gilt} />
      <mesh geometry={geos.collar} material={mats.plaster} castShadow receiveShadow />
      <group name="nobake"><NightSky y={geos.oculusTop + 0.9} r={ROTUNDA.oculus + 0.6} /></group>
      <group name="occluder"><Railings mats={mats} /></group>
    </group>
  )
}

function NightSky({ y, r }: { y: number; r: number }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform float uTime;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        vec2 p = vUv * 60.0; vec2 i = floor(p); vec2 f = fract(p) - 0.5;
        float s = step(0.965, h(i)) * smoothstep(0.12, 0.0, length(f)) * (0.6 + 0.4 * sin(uTime * 2.0 + h(i) * 40.0));
        vec2 m = vUv - vec2(0.62, 0.58);
        float moonGlow = exp(-dot(m, m) * 22.0);
        vec3 col = mix(vec3(0.004, 0.008, 0.02), vec3(0.03, 0.05, 0.09), moonGlow) + s * vec3(0.8, 0.85, 1.0) * 1.4;
        col += smoothstep(0.065, 0.055, length(m)) * vec3(1.6, 1.65, 1.8);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }), [])
  useFrame((_, dt) => { mat.uniforms.uTime.value += dt })
  return (
    <mesh position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={mat}>
      <circleGeometry args={[r, 64]} />
    </mesh>
  )
}

function Railings({ mats }: { mats: LibraryMaterials }) {
  const { rails, balusters, count, matrices } = useMemo(() => {
    const rails: THREE.BufferGeometry[] = []
    const matrices: THREE.Matrix4[] = []
    const r = ROTUNDA.balconyInner + 0.06
    for (const b of ROTUNDA.balconies) {
      const top = b + 0.25
      const hand = new THREE.TorusGeometry(r, 0.035, 10, 256).rotateX(Math.PI / 2).translate(0, top + 1.02, 0)
      const lower = new THREE.TorusGeometry(r, 0.016, 8, 256).rotateX(Math.PI / 2).translate(0, top + 0.12, 0)
      const mid = new THREE.TorusGeometry(r, 0.01, 8, 256).rotateX(Math.PI / 2).translate(0, top + 0.86, 0)
      rails.push(hand, lower, mid)
      const n = Math.round((Math.PI * 2 * r) / 0.16)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        matrices.push(new THREE.Matrix4().makeTranslation(Math.sin(a) * r, top + 0.57, Math.cos(a) * r))
      }
    }
    const balusters = new THREE.CylinderGeometry(0.009, 0.009, 0.9, 8)
    return { rails: mergeGeometries(rails.map((g) => g.toNonIndexed()))!, balusters, count: matrices.length, matrices }
  }, [])
  const ref = useRef<THREE.InstancedMesh>(null!)
  useMemo(() => setTimeout(() => {
    if (!ref.current) return
    matrices.forEach((m, i) => ref.current.setMatrixAt(i, m))
    ref.current.instanceMatrix.needsUpdate = true
    ref.current.computeBoundingSphere()
  }), [matrices])
  return (
    <group>
      <mesh geometry={rails} material={mats.brass} castShadow />
      <instancedMesh ref={ref} args={[balusters, mats.brass, count]} castShadow />
    </group>
  )
}

/** Arched frames over the five ground-floor arches (open and sealed), with pilasters and a gilt keystone. */
function Openings({ mats }: { mats: LibraryMaterials }) {
  const R = ROTUNDA.radius
  const half = R * Math.tan(ROTUNDA.openingHalfAngle) // ≈ 2.29
  const geo = useMemo(() => {
    const frame = archWall(half * 2 + 1.0, ROTUNDA.openingHeight, half * 2 - 0.1, SPRING, 0.55, 1.2)
    const pil = [boxAt(0.42, ROTUNDA.openingHeight, 0.14, -half - 0.12, ROTUNDA.openingHeight / 2, -0.07), boxAt(0.42, ROTUNDA.openingHeight, 0.14, half + 0.12, ROTUNDA.openingHeight / 2, -0.07)]
    const caps = [boxAt(0.55, 0.12, 0.22, -half - 0.12, SPRING, -0.1), boxAt(0.55, 0.12, 0.22, half + 0.12, SPRING, -0.1)]
    const g = mergeGeometries([frame, ...pil, ...caps].map((x) => x.toNonIndexed()))!
    // keystone: a tapered block set into the crown of the arch
    const ks = new THREE.Shape()
    ks.moveTo(-0.13, 0); ks.lineTo(0.13, 0); ks.lineTo(0.2, 0.5); ks.lineTo(-0.2, 0.5); ks.closePath()
    const key = new THREE.ExtrudeGeometry(ks, { depth: 0.08, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 })
    key.translate(0, SPRING + half - 0.2, -0.1)
    return { g, key }
  }, [half])
  return (
    <group>
      {ARCH_ANGLES.map((a, i) => (
        <group key={i} rotation={[0, a, 0]}>
          {/* local +z points outward; frame front face at radius R */}
          <group position={[0, 0, R - 0.02]}>
            <mesh geometry={geo.g} material={mats.wood} castShadow receiveShadow />
            <mesh geometry={geo.key} material={mats.gilt} />
          </group>
        </group>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- Wings
function Wing({ angle, mats, id }: { angle: number; mats: LibraryMaterials; id: string }) {
  const R = ROTUNDA.radius
  const half = R * Math.tan(ROTUNDA.openingHalfAngle)
  const W = WING.halfWidth
  const passEnd = WING_END - Math.floor((WING.length - 1.2) / WING.bayWidth) * WING.bayWidth // where shelving starts
  const g = useMemo(() => {
    const L = WING_END - R
    const floor = setWorldUV(new THREE.PlaneGeometry(W * 2 + 0.8, L + 1.2).rotateX(-Math.PI / 2).translate(0, 0.001, R + L / 2 + 0.2), 'xz', 2.4)
    // passage between rotunda and wing: walls + barrel vault matching the arch
    const passL = passEnd - R
    const passWalls = [boxAt(0.3, SPRING, passL, -half - 0.1, SPRING / 2, R + passL / 2), boxAt(0.3, SPRING, passL, half + 0.1, SPRING / 2, R + passL / 2)]
    const passVault = new THREE.CylinderGeometry(half - 0.05, half - 0.05, passL, 48, 1, true, -Math.PI / 2, Math.PI)
    passVault.rotateX(-Math.PI / 2).translate(0, SPRING, R + passL / 2)
    setWorldUV(passVault, 'box', 1.4)
    // wall where the wing begins (faces the wing), with the same arch
    const startWall = archWall(W * 2 + 0.8, WING.vaultSpring + W + 0.2, half * 2 - 0.1, SPRING, 0.3, 1.5)
    startWall.translate(0, 0, passEnd - 0.3)
    // frieze above the shelving and the barrel vault
    const frieze = [boxAt(0.4, WING.vaultSpring - WING.shelfHeight, WING_END - passEnd, -W - 0.2, (WING.vaultSpring + WING.shelfHeight) / 2, (WING_END + passEnd) / 2), boxAt(0.4, WING.vaultSpring - WING.shelfHeight, WING_END - passEnd, W + 0.2, (WING.vaultSpring + WING.shelfHeight) / 2, (WING_END + passEnd) / 2)]
    const vault = new THREE.CylinderGeometry(W, W, WING_END - passEnd, 64, 1, true, -Math.PI / 2, Math.PI)
    vault.rotateX(-Math.PI / 2).translate(0, WING.vaultSpring, (WING_END + passEnd) / 2)
    setWorldUV(vault, 'box', 1.6)
    const ribs: THREE.BufferGeometry[] = []
    for (let z = passEnd + 0.05; z <= WING_END; z += 2) {
      const t = new THREE.TorusGeometry(W - 0.04, 0.09, 10, 48, Math.PI)
      t.translate(0, WING.vaultSpring, z)
      ribs.push(t.toNonIndexed())
    }
    const ribGeo = setWorldUV(mergeGeometries(ribs)!, 'box', 1)
    // backs of the side shelving and the end wall
    const backs = [boxAt(0.1, WING.shelfHeight, WING_END - passEnd, -W - 0.45, WING.shelfHeight / 2, (WING_END + passEnd) / 2), boxAt(0.1, WING.shelfHeight, WING_END - passEnd, W + 0.45, WING.shelfHeight / 2, (WING_END + passEnd) / 2), boxAt(W * 2 + 1, WING.shelfHeight, 0.1, 0, WING.shelfHeight / 2, WING_END + 0.45)]
    // end wall above the shelves with a lunette window
    const endWall = archWall(W * 2 + 0.8, WING.vaultSpring + W + 0.2 - WING.shelfHeight, 2.8, WING.vaultSpring - WING.shelfHeight + 0.25, 0.3, 1.5)
    // flip the hole up to the lunette position: archWall's hole starts at y=0, so raise it with a separate solid lower band
    endWall.translate(0, WING.shelfHeight, WING_END + 0.05)
    const lowerBand = boxAt(2.8, 0.55, 0.3, 0, WING.shelfHeight + 0.275, WING_END + 0.2)
    // featured case dressing: pilasters, base, crown and crest
    const F = WING.featured
    const fz = featuredFaceR
    const fcase = [
      boxAt(0.16, F.height + 0.1, F.depth + 0.12, -F.width / 2 - 0.08, (F.height + 0.1) / 2, fz + F.depth / 2 - 0.04, 1),
      boxAt(0.16, F.height + 0.1, F.depth + 0.12, F.width / 2 + 0.08, (F.height + 0.1) / 2, fz + F.depth / 2 - 0.04, 1),
      boxAt(F.width + 0.5, 0.14, F.depth + 0.22, 0, F.height + 0.07, fz + F.depth / 2 - 0.06, 1),
      boxAt(F.width + 0.36, 0.1, F.depth + 0.16, 0, F.height + 0.19, fz + F.depth / 2 - 0.04, 1),
      boxAt(F.width + 0.62, 0.08, F.depth + 0.28, 0, F.height + 0.28, fz + F.depth / 2 - 0.08, 1),
      boxAt(F.width + 0.3, 0.12, F.depth + 0.1, 0, 0.06, fz + F.depth / 2, 1),
      boxAt(0.3, WING.shelfHeight, 0.6, -F.width / 2 - 0.3, WING.shelfHeight / 2, WING_END - 0.1, 1),
      boxAt(0.3, WING.shelfHeight, 0.6, F.width / 2 + 0.3, WING.shelfHeight / 2, WING_END - 0.1, 1),
    ]
    const caseGeo = mergeGeometries(fcase.map((x) => x.toNonIndexed()))!
    const fillBack = boxAt(F.width + 0.3, WING.shelfHeight, 0.1, 0, WING.shelfHeight / 2, fz + F.depth + 0.05)
    const crest = boxAt(0.9, 0.42, 0.05, 0, F.height + 0.55, fz + 0.12, 1)
    const lampBar = new THREE.CylinderGeometry(0.035, 0.035, 1.9, 24).rotateZ(Math.PI / 2).translate(0, F.height - 0.02, fz - 0.32)
    const lampArms = [boxAt(0.02, 0.02, 0.36, -0.7, F.height + 0.04, fz - 0.16), boxAt(0.02, 0.02, 0.36, 0.7, F.height + 0.04, fz - 0.16)]
    const lamp = mergeGeometries([lampBar.toNonIndexed(), ...lampArms.map((x) => x.toNonIndexed())])!
    // reading table: walnut frame with a green leather top
    const tz = R + WING.length * 0.46
    const table = mergeGeometries([
      boxAt(1.2, 0.06, 2.6, 0, 0.76, tz, 1), boxAt(1.1, 0.12, 2.5, 0, 0.67, tz, 1),
      ...[[-0.5, -1.15], [0.5, -1.15], [-0.5, 1.15], [0.5, 1.15]].map(([x, z]) => boxAt(0.08, 0.64, 0.08, x, 0.32, tz + z, 1)),
      boxAt(0.9, 0.04, 2.2, 0, 0.12, tz, 1),
    ].map((x) => x.toNonIndexed()))!
    const tableTop = boxAt(1.0, 0.005, 2.4, 0, 0.792, tz, 0.8)
    return { floor, passWalls: mergeGeometries(passWalls.map((x) => x.toNonIndexed()))!, passVault, startWall, frieze: mergeGeometries(frieze.map((x) => x.toNonIndexed()))!, vault, ribGeo, backs: mergeGeometries(backs.map((x) => x.toNonIndexed()))!, endWall, lowerBand, caseGeo, fillBack, crest, lamp, table, tableTop }
  }, [R, W, half, passEnd])
  return (
    <group rotation={[0, angle, 0]} name={`bake:${id}`}>
      <mesh geometry={g.floor} material={mats.parquet} receiveShadow />
      <mesh geometry={g.passWalls} material={mats.plaster} receiveShadow />
      <mesh geometry={g.passVault} material={mats.dome} receiveShadow />
      <mesh geometry={g.startWall} material={mats.plaster} receiveShadow castShadow />
      <mesh geometry={g.frieze} material={mats.plaster} receiveShadow />
      <mesh geometry={g.vault} material={mats.dome} receiveShadow />
      <mesh geometry={g.ribGeo} material={mats.wood} receiveShadow />
      <mesh geometry={g.backs} material={mats.woodDark} receiveShadow />
      <mesh geometry={g.endWall} material={mats.plaster} receiveShadow />
      <mesh geometry={g.lowerBand} material={mats.plaster} receiveShadow />
      <mesh geometry={g.caseGeo} material={mats.wood} castShadow receiveShadow />
      <mesh geometry={g.fillBack} material={mats.woodDark} />
      <mesh geometry={g.crest} material={mats.gilt} />
      <mesh geometry={g.lamp} material={mats.brass} />
      <mesh geometry={g.table} material={mats.wood} castShadow receiveShadow />
      <mesh geometry={g.tableTop} material={mats.leatherTop} receiveShadow />
      <Lunette z={WING_END + 0.22} y={WING.vaultSpring + 0.25} r={1.4} mats={mats} />
    </group>
  )
}

/** Moonlit glass behind the wing's end-wall lunette. */
function Lunette({ z, y, r, mats }: { z: number; y: number; r: number; mats: LibraryMaterials }) {
  const glass = useMemo(() => new THREE.MeshStandardMaterial({ name: 'lunetteGlass', color: '#0b1222', emissive: '#22355e', emissiveIntensity: 0.9, roughness: 0.15, metalness: 0 }), [])
  const geo = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-r, -0.95); s.lineTo(-r, 0); s.absarc(0, 0, r, Math.PI, 0, true); s.lineTo(r, -0.95); s.lineTo(-r, -0.95)
    const glassG = new THREE.ShapeGeometry(s, 48)
    const bars: THREE.BufferGeometry[] = []
    for (let i = -2; i <= 2; i++) { const x = i * (r / 2.6); const top = Math.sqrt(Math.max(r * r - x * x, 0)); bars.push(boxAt(0.04, top + 0.95, 0.05, x, (top - 0.95) / 2, 0.02)) }
    bars.push(boxAt(r * 2, 0.05, 0.05, 0, 0, 0.02), boxAt(r * 1.66, 0.04, 0.05, 0, r * 0.55, 0.02), boxAt(r * 2, 0.04, 0.05, 0, -0.5, 0.02))
    return { glassG, bars: mergeGeometries(bars.map((b) => b.toNonIndexed()))! }
  }, [r])
  return (
    <group position={[0, y, z]} rotation={[0, Math.PI, 0]} name="emit:lunette">
      <mesh geometry={geo.glassG} material={glass} />
      <mesh geometry={geo.bars} material={mats.woodDark} position={[0, 0, -0.03]} />
    </group>
  )
}

// ---------------------------------------------------------------- Vestibule & doors
function Vestibule({ mats }: { mats: LibraryMaterials }) {
  const V = VESTIBULE
  const R = ROTUNDA.radius
  const half = R * Math.tan(ROTUNDA.openingHalfAngle)
  const g = useMemo(() => {
    const L = V.end - R
    const floor = setWorldUV(new THREE.PlaneGeometry(V.halfWidth * 2 + 0.4, L + 0.6).rotateX(-Math.PI / 2).translate(0, 0.001, R + L / 2 + 0.2), 'xz', 2.0)
    const walls = [boxAt(0.3, V.height - V.halfWidth + 0.1, L, -V.halfWidth - 0.15, (V.height - V.halfWidth) / 2, R + L / 2), boxAt(0.3, V.height - V.halfWidth + 0.1, L, V.halfWidth + 0.15, (V.height - V.halfWidth) / 2, R + L / 2)]
    const wains = [boxAt(0.06, 1.25, L, -V.halfWidth + 0.03, 0.625, R + L / 2, 1), boxAt(0.06, 1.25, L, V.halfWidth - 0.03, 0.625, R + L / 2, 1)]
    const rails = [boxAt(0.1, 0.06, L, -V.halfWidth + 0.04, 1.27, R + L / 2, 1), boxAt(0.1, 0.06, L, V.halfWidth - 0.04, 1.27, R + L / 2, 1)]
    const vault = new THREE.CylinderGeometry(V.halfWidth, V.halfWidth, L, 48, 1, true, -Math.PI / 2, Math.PI)
    vault.rotateX(-Math.PI / 2).translate(0, V.height - V.halfWidth, R + L / 2)
    setWorldUV(vault, 'box', 1.6)
    const endWall = boxAt(V.halfWidth * 2 + 0.6, V.height + 0.2, 0.3, 0, (V.height + 0.2) / 2, V.end + 0.15)
    // the door wall: arched doorway
    const doorWall = archWall(V.halfWidth * 2 + 0.6, V.height + 0.2, 3.4, 3.1, 0.5, 1.4)
    doorWall.translate(0, 0, V.doorR - 0.25)
    const frame = archWall(4.0, 5.2, 3.4, 3.1, 0.62, 1)
    frame.translate(0, 0, V.doorR - 0.31)
    // flat ceiling joins between rotunda arch and vestibule vault
    const joinWall = archWall(V.halfWidth * 2 + 0.6, V.height + 0.2, half * 2 - 0.1, SPRING, 0.3, 1.5)
    joinWall.translate(0, 0, R + 0.45)
    return { floor, walls: mergeGeometries(walls.map((x) => x.toNonIndexed()))!, wains: mergeGeometries([...wains, ...rails].map((x) => x.toNonIndexed()))!, vault, endWall, doorWall, frame, joinWall }
  }, [V, R, half])
  return (
    <group>
      <mesh geometry={g.floor} material={mats.tiles} receiveShadow />
      <mesh geometry={g.walls} material={mats.plaster} receiveShadow />
      <mesh geometry={g.wains} material={mats.wood} receiveShadow />
      <mesh geometry={g.vault} material={mats.dome} receiveShadow />
      <mesh geometry={g.endWall} material={mats.plaster} receiveShadow />
      <mesh geometry={g.doorWall} material={mats.plaster} receiveShadow castShadow />
      <mesh geometry={g.frame} material={mats.wood} receiveShadow castShadow />
      <mesh geometry={g.joinWall} material={mats.plaster} receiveShadow />
      <group name="nobake"><GreatDoors mats={mats} /></group>
    </group>
  )
}

/**
 * One walnut door leaf, hinged at x = 0, closing toward +x, with an arched top springing at `spring`:
 * raised panels on both faces, rows of brass studs and a ring pull.
 */
function doorLeaf(leafW: number, spring: number, t = 0.12) {
  const parts: THREE.BufferGeometry[] = []
  const s = new THREE.Shape()
  s.moveTo(0, 0); s.lineTo(leafW, 0); s.lineTo(leafW, spring + leafW)
  s.absarc(leafW, spring, leafW, Math.PI / 2, Math.PI, false)
  s.lineTo(0, 0)
  const body = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 32 })
  body.translate(0, 0, -t / 2)
  parts.push(setWorldUV(body, 'box', 1.2))
  // two raised panels on each face, the upper one ending just under the arch
  const lowH = spring * 0.36, upH = spring * 0.42
  const panels = [[0.3, lowH], [0.3 + lowH + 0.2, upH]] as const
  for (const side of [1, -1]) {
    for (const [y0, h] of panels) {
      parts.push(boxAt(leafW - 0.4, h, 0.03, leafW / 2, y0 + h / 2, side * (t / 2 + 0.012), 1))
      parts.push(boxAt(leafW - 0.56, h - 0.16, 0.02, leafW / 2, y0 + h / 2, side * (t / 2 + 0.03), 1))
    }
  }
  const studs: THREE.BufferGeometry[] = []
  for (const side of [1, -1]) {
    for (const y of [0.18, 0.3 + lowH + 0.1, spring - 0.1]) {
      for (let i = 0; i < 7; i++) {
        const sp = new THREE.SphereGeometry(0.022, 10, 6)
        sp.scale(1, 1, 0.6).translate(0.12 + i * ((leafW - 0.24) / 6), y, side * (t / 2 + 0.006))
        studs.push(sp.toNonIndexed())
      }
    }
  }
  const ring = new THREE.TorusGeometry(0.09, 0.013, 10, 32).translate(leafW - 0.22, 1.25, t / 2 + 0.05)
  const ringBack = new THREE.TorusGeometry(0.09, 0.013, 10, 32).translate(leafW - 0.22, 1.25, -t / 2 - 0.05)
  const plate = new THREE.CylinderGeometry(0.07, 0.07, 0.015, 24).rotateX(Math.PI / 2).translate(leafW - 0.22, 1.36, t / 2 + 0.01)
  const brass = mergeGeometries([...studs, ring.toNonIndexed(), ringBack.toNonIndexed(), plate.toNonIndexed()])!
  return { wood: mergeGeometries(parts.map((p) => p.toNonIndexed()))!, brass }
}

/** The two arches with no wing behind them: closed pairs of doors set into the arch. */
function SealedDoors({ mats }: { mats: LibraryMaterials }) {
  const R = ROTUNDA.radius
  const leafW = R * Math.tan(ROTUNDA.openingHalfAngle) - 0.05 // fills the arch: (hole width) / 2
  const geo = useMemo(() => doorLeaf(leafW, SPRING), [leafW])
  return (
    <group>
      {SEALED_ANGLES.map((a, i) => (
        <group key={i} rotation={[0, a, 0]}>
          {/* local +z points outward: the leaves stand in the arch, just behind the frame's face */}
          <group position={[0, 0, R + 0.3]}>
            {[-1, 1].map((side) => (
              <group key={side} position={[side * leafW, 0, 0]} scale={[-side, 1, 1]}>
                <mesh geometry={geo.wood} material={mats.wood} castShadow receiveShadow />
                <mesh geometry={geo.brass} material={mats.brass} />
              </group>
            ))}
          </group>
        </group>
      ))}
    </group>
  )
}

/** Two tall walnut leaves with raised panels, brass studs and ring pulls; they swing open as you leave the first stop. */
function GreatDoors({ mats }: { mats: LibraryMaterials }) {
  const V = VESTIBULE
  const leafW = 1.7
  const geo = useMemo(() => doorLeaf(leafW, 3.1), [leafW])
  const left = useRef<THREE.Group>(null!)
  const right = useRef<THREE.Group>(null!)
  const open = useRef(0)
  useFrame(({ camera }, dt) => {
    // open as the visitor steps toward them (path or free roam)
    const near = Math.abs(camera.position.x) < 3 && camera.position.z > ROTUNDA.radius
    const target = near ? 1 - THREE.MathUtils.smoothstep(camera.position.z, V.doorR + 3.0, V.doorR + 4.0) : 1
    open.current += (target - open.current) * (1 - Math.exp(-dt * 2.2))
    const a = open.current * 1.75
    doorState.open = open.current
    doorState.outside = camera.position.z > V.doorR + 0.2 && Math.abs(camera.position.x) < V.halfWidth + 0.5
    left.current.rotation.y = a
    right.current.rotation.y = -a
  })
  return (
    <group position={[0, 0, V.doorR]}>
      {/* hinges at ±1.7; leaves swing toward the rotunda (−z) */}
      <group ref={left} position={[-leafW, 0, 0]}>
        <mesh geometry={geo.wood} material={mats.wood} castShadow receiveShadow />
        <mesh geometry={geo.brass} material={mats.brass} />
      </group>
      <group ref={right} position={[leafW, 0, 0]} scale={[-1, 1, 1]}>
        <mesh geometry={geo.wood} material={mats.wood} castShadow receiveShadow />
        <mesh geometry={geo.brass} material={mats.brass} />
      </group>
    </group>
  )
}

function CentralDesk({ mats }: { mats: LibraryMaterials }) {
  const g = useMemo(() => {
    const body = lathe([[1.15, 0], [1.6, 0], [1.6, 0.1], [1.55, 0.12], [1.55, 0.9], [1.62, 0.92], [1.62, 0.98], [1.1, 0.98], [1.1, 0.9], [1.15, 0.88], [1.15, 0]], 96, 1)
    const top = lathe([[1.14, 0.985], [1.6, 0.985]], 96, 0.8)
    const lines: THREE.BufferGeometry[] = []
    // drawer fronts: a ring of card-catalogue drawers
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2
      for (let row = 0; row < 3; row++) {
        const b = boxAt(0.2, 0.18, 0.02, 0, 0.3 + row * 0.22, 0, 1)
        b.rotateY(a).translate(Math.sin(a) * 1.56, 0, Math.cos(a) * 1.56)
        lines.push(b.toNonIndexed())
      }
    }
    const pulls: THREE.BufferGeometry[] = []
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2
      for (let row = 0; row < 3; row++) {
        const b = new THREE.BoxGeometry(0.06, 0.018, 0.02)
        b.rotateY(a).translate(Math.sin(a) * 1.585, 0.3 + row * 0.22, Math.cos(a) * 1.585)
        pulls.push(b.toNonIndexed())
      }
    }
    return { body, top, drawers: mergeGeometries(lines)!, pulls: mergeGeometries(pulls)! }
  }, [])
  return (
    <group>
      <mesh geometry={g.body} material={mats.wood} castShadow receiveShadow />
      <mesh geometry={g.top} material={mats.leatherTop} receiveShadow />
      <mesh geometry={g.drawers} material={mats.woodDark} receiveShadow />
      <mesh geometry={g.pulls} material={mats.brass} />
    </group>
  )
}

export function Architecture({ mats }: { mats: LibraryMaterials }) {
  return (
    <group name="architecture">
      <group name="bake:rotunda">
        <RotundaFloor mats={mats} />
        <RotundaShell mats={mats} />
        <Openings mats={mats} />
        <SealedDoors mats={mats} />
        <CentralDesk mats={mats} />
      </group>
      <group name="bake:vestibule"><Vestibule mats={mats} /></group>
      {WINGS.map((w) => <Wing key={w.id} id={w.id} angle={w.angle} mats={mats} />)}
    </group>
  )
}
