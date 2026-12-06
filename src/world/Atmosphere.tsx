import * as THREE from 'three'
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { ROTUNDA } from './layout'
import { MOON_DIR } from './Lights'
import { PRESETS, useStore } from '../state/store'

const OCULUS_Y = ROTUNDA.domeBase + ROTUNDA.domeRadius * Math.sin(Math.acos(ROTUNDA.oculus / ROTUNDA.domeRadius))
// where the moonbeam through the oculus lands on the floor
export const SHAFT_TOP = new THREE.Vector3(0, OCULUS_Y, 0)
export const SHAFT_BOTTOM = SHAFT_TOP.clone().addScaledVector(MOON_DIR, -OCULUS_Y / MOON_DIR.y)

/** Soft moonbeam: an open cylinder from the oculus to the floor, brightest where it is thickest to the eye. */
function MoonShaft() {
  const { geo, mat } = useMemo(() => {
    const segs = 64, rings = 24
    const pos: number[] = [], h: number[] = [], idx: number[] = []
    const r0 = ROTUNDA.oculus * 0.95, r1 = ROTUNDA.oculus * 1.25
    for (let j = 0; j <= rings; j++) {
      const f = j / rings
      const c = SHAFT_TOP.clone().lerp(SHAFT_BOTTOM, f)
      const r = THREE.MathUtils.lerp(r0, r1, f)
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2
        pos.push(c.x + Math.sin(a) * r, c.y, c.z + Math.cos(a) * r)
        h.push(f)
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i, b = a + segs + 1
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAxis: { value: SHAFT_TOP.clone().sub(SHAFT_BOTTOM).normalize() }, uBottom: { value: SHAFT_BOTTOM }, uIntensity: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute float aH; varying float vH; varying vec3 vW; varying vec3 vN;
        void main(){ vH = aH; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying float vH; varying vec3 vW; varying vec3 vN; uniform float uTime; uniform vec3 uAxis; uniform vec3 uBottom; uniform float uIntensity;
        float n3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
        float noise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(mix(n3(i),n3(i+vec3(1,0,0)),f.x),mix(n3(i+vec3(0,1,0)),n3(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(n3(i+vec3(0,0,1)),n3(i+vec3(1,0,1)),f.x),mix(n3(i+vec3(0,1,1)),n3(i+vec3(1,1,1)),f.x),f.y),f.z); }
        void main(){
          vec3 V = normalize(cameraPosition - vW);
          // perpendicular view component: rim (grazing) is thin, centre is thick
          vec3 Np = normalize(vN - uAxis * dot(vN, uAxis));
          vec3 Vp = normalize(V - uAxis * dot(V, uAxis));
          float thick = pow(abs(dot(Np, Vp)), 1.6);
          float fade = smoothstep(0.0, 0.18, vH) * smoothstep(1.0, 0.82, vH);
          float n = noise(vW * 0.9 + vec3(0.0, -uTime * 0.12, uTime * 0.05)) * 0.6 + noise(vW * 2.3 - uTime * 0.07) * 0.4;
          float a = thick * fade * (0.55 + 0.6 * n) * 0.03 * uIntensity;
          gl_FragColor = vec4(vec3(0.62, 0.72, 1.0) * a, 1.0);
        }`,
    })
    return { geo, mat }
  }, [])
  useFrame((_, dt) => { mat.uniforms.uTime.value += dt })
  return <mesh geometry={geo} material={mat} renderOrder={10} frustumCulled={false} />
}

/** Dust motes drifting through the whole rotunda, glinting where the moonbeam or lamplight catches them. */
function Dust({ count = 6000 }: { count?: number }) {
  const { geo, mat } = useMemo(() => {
    const p = new Float32Array(count * 3), s = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      // half the motes cluster in the moonbeam, the rest fill the room
      const inBeam = i % 2 === 0
      if (inBeam) {
        const f = Math.random()
        const c = SHAFT_TOP.clone().lerp(SHAFT_BOTTOM, f)
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * ROTUNDA.oculus * 1.15
        p.set([c.x + Math.sin(a) * r, c.y, c.z + Math.cos(a) * r], i * 3)
      } else {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 11.5
        p.set([Math.sin(a) * r, Math.random() * 14, Math.cos(a) * r], i * 3)
      }
      s[i] = Math.random()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(s, 1))
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAxis: { value: SHAFT_TOP.clone().sub(SHAFT_BOTTOM).normalize() }, uBottom: { value: SHAFT_BOTTOM }, uPx: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aSeed; uniform float uTime; uniform float uPx; uniform vec3 uAxis; uniform vec3 uBottom; varying float vB;
        void main(){
          vec3 p = position;
          float t = uTime * (0.03 + aSeed * 0.05);
          p += vec3(sin(t * 3.1 + aSeed * 40.0), sin(t * 1.7 + aSeed * 13.0) * 0.6 - 0.15 * mod(uTime * 0.02 + aSeed, 1.0), cos(t * 2.3 + aSeed * 23.0)) * 0.35;
          vec3 d = p - uBottom; float along = dot(d, uAxis);
          float rad = length(d - uAxis * along);
          float beam = smoothstep(${(ROTUNDA.oculus * 1.2).toFixed(2)}, ${(ROTUNDA.oculus * 0.6).toFixed(2)}, rad);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.6 + 0.4 * sin(uTime * (1.0 + aSeed * 3.0) + aSeed * 60.0);
          vB = (0.02 + beam * 0.42) * tw;
          gl_PointSize = uPx * (0.7 + aSeed * 1.1) * clamp(2.4 / -mv.z, 0.35, 1.6);
        }`,
      fragmentShader: `varying float vB; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)); gl_FragColor = vec4(vec3(1.0, 0.95, 0.86) * a * vB * 0.9, 1.0); }`,
    })
    return { geo, mat }
  }, [count])
  useFrame(({ gl }, dt) => { mat.uniforms.uTime.value += dt; mat.uniforms.uPx.value = gl.getPixelRatio() })
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={11} />
}

export function Atmosphere() {
  const quality = useStore((s) => s.quality)
  const v = PRESETS[quality].volumetrics
  return (
    <group>
      {v && <MoonShaft />}
      <Dust count={v ? 7000 : 2500} />
    </group>
  )
}
