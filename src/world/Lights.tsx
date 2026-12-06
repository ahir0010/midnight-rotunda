import * as THREE from 'three'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { ROTUNDA, WING, WINGS, VESTIBULE, featuredFaceR, radial } from './layout'
import { CHANDELIER_Y } from './Props'
import { PRESETS, useStore } from '../state/store'
import type { LibraryMaterials } from './materials'

export const MOON_DIR = new THREE.Vector3(3.2, 40, -4.6).normalize()

const WARM = '#ffc28a'
const LAMP = '#ffb877'

/** Small brass bracket lamp with a frosted globe (emissive; light comes from nearby point lights). */
function Sconce({ position, mats, rotY }: { position: THREE.Vector3; mats: LibraryMaterials; rotY: number }) {
  const globe = useMemo(() => new THREE.MeshStandardMaterial({ color: '#fff1dc', emissive: '#ffb066', emissiveIntensity: 6, roughness: 0.4 }), [])
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh material={globe} position={[0, 0.16, 0.22]}>
        <sphereGeometry args={[0.085, 24, 16]} />
      </mesh>
      <mesh material={mats.brass} position={[0, 0.06, 0.22]}>
        <cylinderGeometry args={[0.04, 0.05, 0.06, 16]} />
      </mesh>
      <mesh material={mats.brass} position={[0, 0.02, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.24, 8]} />
      </mesh>
      <mesh material={mats.brass} position={[0, 0.02, -0.005]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.02, 16]} />
      </mesh>
    </group>
  )
}

/** Hanging brass pendant with an opal glass globe: the main light down the length of each wing. */
function Pendant({ position, mats }: { position: THREE.Vector3; mats: LibraryMaterials }) {
  const globe = useMemo(() => new THREE.MeshStandardMaterial({ color: '#fff4e2', emissive: '#ffcf96', emissiveIntensity: 5, roughness: 0.35 }), [])
  const chain = WING.vaultSpring + WING.halfWidth - 0.1 - position.y
  return (
    <group position={position}>
      <mesh material={globe}><sphereGeometry args={[0.17, 32, 20]} /></mesh>
      <mesh material={mats.brass} position={[0, 0.16, 0]}><cylinderGeometry args={[0.07, 0.11, 0.08, 24]} /></mesh>
      <mesh material={mats.brass} position={[0, 0.2 + chain / 2, 0]}><cylinderGeometry args={[0.008, 0.008, chain, 6]} /></mesh>
      <pointLight color={LAMP} intensity={14} distance={11} decay={2} position={[0, -0.05, 0]} />
    </group>
  )
}

export function Lights({ mats }: { mats: LibraryMaterials }) {
  const quality = useStore((s) => s.quality)
  const preset = PRESETS[quality]
  // once the rotunda is baked, the moon (and its big shadow pass) lives in the lightmaps
  const moonLive = useStore((s) => s.bakedGroups.includes('rotunda'))
  const moonBaked = useMemo(() => !!(window as unknown as { __bakedManifest?: Record<string, unknown> }).__bakedManifest?.rotunda, [])
  const moon = useRef<THREE.DirectionalLight>(null!)
  const { scene } = useThree()

  useEffect(() => {
    const l = moon.current
    l.target.position.set(0, 0, 0)
    scene.add(l.target)
    return () => { scene.remove(l.target) }
  }, [scene])

  // the sconces sit on the first-balcony fascia, midway between openings
  const sconces = useMemo(() => [36, 108, 180, 252, 324].map((d) => THREE.MathUtils.degToRad(d)), [])
  const upper = useMemo(() => [0, 72, 144, 216, 288].map((d) => THREE.MathUtils.degToRad(d)), [])

  // wing lights fade in only near their wing (no shader recompiles: intensity only)
  const wingLights = useRef<(THREE.Light | null)[]>([])
  useFrame(({ camera }) => {
    const c = camera.position
    WINGS.forEach((w, i) => {
      const along = c.x * Math.sin(w.angle) + c.z * Math.cos(w.angle)
      const k = THREE.MathUtils.smoothstep(along, 4, 12)
      const desk = wingLights.current[i * 2], spot = wingLights.current[i * 2 + 1]
      if (desk) desk.intensity = 7 * (0.35 + 0.65 * k)
      if (spot) spot.intensity = 26 * (0.35 + 0.65 * k)
    })
  })

  return (
    <group>
      <hemisphereLight args={['#1c2640', '#140d08', 0.07]} />
      <directionalLight
        ref={moon}
        position={MOON_DIR.clone().multiplyScalar(45).toArray()}
        color="#9fb6ea"
        intensity={moonBaked || moonLive ? 0 : 3.2}
        userData={{ bakeIntensity: 3.2 }}
        castShadow={preset.shadows > 0 && !moonBaked}
        shadow-mapSize={[preset.shadows || 512, preset.shadows || 512]}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={10}
        shadow-camera-far={70}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
      {/* chandelier */}
      <pointLight position={[0, CHANDELIER_Y + 1.0, 0]} color={WARM} intensity={110} distance={0} decay={2} />
      {/* balcony sconces: lights + fittings */}
      {sconces.map((a, i) => {
        const p = radial(a, ROTUNDA.balconyInner - 0.05, 0, ROTUNDA.balconies[0] - 0.42)
        const lp = radial(a, ROTUNDA.balconyInner - 0.4, 0, ROTUNDA.balconies[0] - 0.2)
        return (
          <group key={i}>
            <Sconce position={p} mats={mats} rotY={a + Math.PI} />
            <pointLight position={lp} color={LAMP} intensity={24} distance={11} decay={2} />
          </group>
        )
      })}
      {upper.map((a, i) => (
        <Sconce key={'u' + i} position={radial(a, ROTUNDA.balconyInner - 0.05, 0, ROTUNDA.balconies[1] - 0.42)} mats={mats} rotY={a + Math.PI} />
      ))}
      {/* bake-only: their light is in the lightmaps; kept (invisible) so the bake export still sees them */}
      {upper.map((a, i) => (
        <pointLight visible={false} key={'ul' + i} position={radial(a + Math.PI / 5, 10.6, 0, 8.6)} color={LAMP} intensity={10} distance={12} decay={2} />
      ))}
      {/* vestibule sconces */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <Sconce position={new THREE.Vector3(s * (VESTIBULE.halfWidth - 0.02), 2.5, 21.6)} mats={mats} rotY={-s * Math.PI / 2} />
          <pointLight position={[s * (VESTIBULE.halfWidth - 0.5), 2.7, 21.2]} color={LAMP} intensity={11} distance={9} decay={2} />
        </group>
      ))}
      {/* wings: green-glass desk lamp and the picture light over the featured case */}
      {WINGS.map((w, i) => {
        const tz = ROTUNDA.radius + WING.length * 0.46
        const desk = radial(w.angle, tz - 0.75, -0.25, 1.2)
        // the picture light sits well out from the case so it reaches into the shelves, not just the top row
        const spotPos = radial(w.angle, featuredFaceR - 1.7, 0, 3.6)
        const spotTarget = radial(w.angle, featuredFaceR + 0.15, 0, 1.25)
        return (
          <group key={w.id}>
            <pointLight visible={false} userData={{ bakeIntensity: 7 }} ref={(l) => { wingLights.current[i * 2] = l }} position={desk} color={WARM} intensity={7} distance={9} decay={2} />
            <SpotAt
              lightRef={(l) => { wingLights.current[i * 2 + 1] = l }}
              position={spotPos}
              target={spotTarget}
              shadows={preset.shadows > 0}
            />
            {[ROTUNDA.radius + 5.5, ROTUNDA.radius + 11.5].map((r) => <Pendant key={r} position={radial(w.angle, r, 0, 4.1)} mats={mats} />)}
          </group>
        )
      })}
    </group>
  )
}

function SpotAt({ position, target, shadows, lightRef }: { position: THREE.Vector3; target: THREE.Vector3; shadows: boolean; lightRef: (l: THREE.SpotLight | null) => void }) {
  const ref = useRef<THREE.SpotLight>(null!)
  const { scene } = useThree()
  // books lift on hover and leave the shelf when pulled: refresh this light's shadows while that happens nearby
  useFrame(({ camera }) => {
    const s = useStore.getState()
    if (!ref.current || camera.position.distanceTo(target) > 5) return
    if (s.hovered || s.pullPhase !== 'idle' || s.focusBookId) ref.current.shadow.needsUpdate = true
  })
  useEffect(() => {
    ref.current.target.position.copy(target)
    scene.add(ref.current.target)
    // the shelves are static: render the shadow map once, refresh only when a book moves (see below)
    ref.current.shadow.autoUpdate = false
    ref.current.shadow.needsUpdate = true
    const t = ref.current.target
    return () => { scene.remove(t) }
  }, [scene, target])
  return (
    <spotLight
      userData={{ bakeIntensity: 26 }}
      ref={(l) => { ref.current = l!; lightRef(l) }}
      position={position}
      color="#ffc07a"
      intensity={26}
      angle={0.5}
      penumbra={0.7}
      distance={8}
      decay={2}
      castShadow={shadows}
      shadow-mapSize={[1024, 1024]}
      shadow-bias={-0.0002}
      shadow-normalBias={0.02}
    />
  )
}
