import * as THREE from 'three'
import { useMemo } from 'react'
import { Clone, useGLTF } from '@react-three/drei'
import { ROTUNDA, WING, WINGS, radial, type GenreId } from './layout'
import type { LibraryMaterials } from './materials'
import { asset } from '../url'

const GLB = (id: string) => asset(`assets/glb/${id}.glb`)

function Model({ id, position, rotation = [0, 0, 0], scale = 1, shadow = true }: { id: string; position: [number, number, number]; rotation?: [number, number, number]; scale?: number; shadow?: boolean }) {
  const { scene } = useGLTF(GLB(id), false, true)
  useMemo(() => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.castShadow = shadow
        m.receiveShadow = true
        const mat = m.material as THREE.MeshStandardMaterial
        if (mat && 'envMapIntensity' in mat) mat.envMapIntensity = 1.1
        // one pass for transparent double-sided parts (sails, glass): no extra back-face program or draw
        if (mat && mat.transparent && mat.side === THREE.DoubleSide) mat.forceSinglePass = true
      }
    })
  }, [scene, shadow])
  return <Clone object={scene} position={position} rotation={rotation} scale={scale} />
}

/** Props load as one batch (the caller's Suspense + WarmGroup pre-compiles them before showing). */
function Lazy({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

export const CHANDELIER_Y = 10.4

function RotundaProps({ mats }: { mats: LibraryMaterials }) {
  const R = ROTUNDA.radius
  const deg = THREE.MathUtils.degToRad
  const at = (a: number, r: number, y = 0) => radial(a, r, 0, y).toArray() as [number, number, number]
  const chainTop = ROTUNDA.domeBase + ROTUNDA.domeRadius * Math.sin(Math.acos(ROTUNDA.oculus / ROTUNDA.domeRadius)) - 0.3
  return (
    <group>
      <Lazy>
        <Model id="Chandelier_02" position={[0, CHANDELIER_Y, 0]} scale={3.4} shadow={false} />
      </Lazy>
      {/* chain up to the oculus collar */}
      <mesh position={[0, (CHANDELIER_Y + 3.4 * 0.9 + chainTop) / 2, 0]} material={mats.brass}>
        <cylinderGeometry args={[0.025, 0.025, chainTop - (CHANDELIER_Y + 3.4 * 0.9), 8]} />
      </mesh>
      <Lazy>
        <Model id="vintage_grandfather_clock_01" position={at(Math.PI, R - 0.45)} rotation={[0, 0, 0]} scale={1.15} />
        <Model id="marble_bust_01" position={at(deg(108), R - 0.5, 1.12)} rotation={[0, deg(108) + Math.PI, 0]} scale={1.3} />
        <Model id="marble_bust_01" position={at(deg(-108), R - 0.5, 1.12)} rotation={[0, deg(-108) + Math.PI, 0]} scale={1.3} />
        <Model id="wooden_ladder" position={at(deg(36), R - 0.55)} rotation={[0, deg(36) + Math.PI, 0]} scale={1.25} />
        <Model id="mantel_clock_01" position={[0.55, 0.99, 1.2]} rotation={[0, 0.4, 0]} scale={1} />
        <Model id="vintage_oil_lamp" position={[-1.3, 0.99, -0.4]} scale={0.6} />
        <Model id="vintage_oil_lamp" position={[1.25, 0.99, -0.6]} scale={0.6} />
        <Model id="brass_candleholders" position={[-0.6, 0.99, 1.25]} rotation={[0, 2.2, 0]} scale={1} />
      </Lazy>
      {/* bust pedestals */}
      {[108, -108].map((d) => (
        <mesh key={d} position={at(deg(d), R - 0.5, 0.56)} material={mats.marble} castShadow receiveShadow>
          <cylinderGeometry args={[0.24, 0.28, 1.12, 32]} />
        </mesh>
      ))}
    </group>
  )
}

function WingProps({ wing }: { wing: (typeof WINGS)[number] }) {
  const tz = ROTUNDA.radius + WING.length * 0.46
  const extras: Record<GenreId, React.ReactNode> = {
    // a shield and a blade for the quests
    fantasy: (
      <>
        <Model id="kite_shield" position={[0, 1.02, tz + 0.5]} rotation={[-Math.PI / 2, 0, 0.3]} scale={0.5} />
        <Model id="antique_estoc" position={[0.05, 0.82, tz - 0.2]} rotation={[0, 0.5, Math.PI / 2]} scale={1} />
      </>
    ),
    // a navigator's desk: ship, compass, lens and spectacles
    'sci-fi': (
      <>
        <Model id="dutch_ship_medium" position={[0, 0.88, tz + 0.55]} rotation={[0, Math.PI / 2, 0]} scale={0.042} />
        <Model id="seadogs_compass" position={[0.25, 0.8, tz - 0.4]} rotation={[0, 0.3, 0]} scale={1} />
        <Model id="magnifying_glass_01" position={[-0.2, 0.8, tz - 0.1]} rotation={[0, 2.1, 0]} scale={1} />
        <Model id="round_spectacles" position={[0.2, 0.8, tz + 0.05]} rotation={[0, 0.6, 0]} scale={1} />
      </>
    ),
  }
  return (
    <group rotation={[0, wing.angle, 0]}>
      <Lazy>
        <Model id="desk_lamp_arm_01" position={[0.32, 0.795, tz - 0.75]} rotation={[0, -Math.PI / 2, 0]} scale={1} />
        <Model id="brass_candleholders" position={[-0.3, 0.795, tz - 1.05]} rotation={[0, 0.7, 0]} scale={0.9} />
        <Model id="ArmChair_01" position={[1.3, 0, tz - 0.5]} rotation={[0, -Math.PI / 2 + 0.25, 0]} scale={1} />
        <Model id="ArmChair_01" position={[-1.3, 0, tz + 0.6]} rotation={[0, Math.PI / 2 - 0.2, 0]} scale={1} />
        <Model id="WoodenTable_02" position={[-1.9, 0, tz - 1.6]} scale={1.3} />
        {extras[wing.id]}
      </Lazy>
    </group>
  )
}

export function Props({ mats }: { mats: LibraryMaterials }) {
  return (
    <group>
      <RotundaProps mats={mats} />
      {WINGS.map((w) => <WingProps key={w.id} wing={w} />)}
    </group>
  )
}
