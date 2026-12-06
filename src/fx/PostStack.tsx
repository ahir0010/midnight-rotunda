import * as THREE from 'three'
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { EffectComposer, N8AO, Bloom, DepthOfField, Vignette, Noise, ToneMapping, SMAA, HueSaturation, BrightnessContrast, ChromaticAberration } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing'
import { PRESETS, useStore } from '../state/store'
import { stops } from '../camera/path'
import { featuredFaceR, radial, WINGS } from '../world/layout'
import { damp } from '../camera/CameraRig'
import { Exposure } from './Exposure'

const tmp = new THREE.Vector3()
const CA = new THREE.Vector2(0.0006, 0.0004)

/** Focus: on the featured shelf when standing at it, on the held book when one is pulled, far otherwise. */
function FocusDriver({ dof }: { dof: React.RefObject<DepthOfFieldEffect | null> }) {
  const focus = useRef(8)
  useFrame(({ camera }, dt) => {
    const e = dof.current
    if (!e) return
    const s = useStore.getState()
    // travelling: almost everything sharp; DOF only "breathes in" at stops
    let target = 14
    let range = 40
    const stop = stops[s.stopIndex]
    const wing = WINGS.find((w) => w.id === stop?.id)
    if (s.pullPhase !== 'idle') { target = 0.55; range = 0.35 }
    else if (s.dwelling && s.stopIndex === 0) { target = Math.max(1, camera.position.z - 19); range = 3 }
    else if (s.dwelling && s.stopIndex === 1) { target = 16; range = 12 }
    else if (wing && s.dwelling) {
      radial(wing.angle, featuredFaceR, 0, 1.4, tmp)
      target = camera.position.distanceTo(tmp)
      range = 1.6
    }
    focus.current += (target - focus.current) * damp(3, dt)
    const coc = e.cocMaterial as unknown as { worldFocusDistance: number; worldFocusRange: number }
    coc.worldFocusDistance = focus.current
    coc.worldFocusRange = range
  })
  return null
}

export function PostStack() {
  const quality = useStore((s) => s.quality)
  const p = PRESETS[quality]
  const dof = useRef<DepthOfFieldEffect>(null)
  return (
    <>
      <EffectComposer multisampling={0} enableNormalPass={false} frameBufferType={THREE.HalfFloatType}>
        {p.ao ? <N8AO aoRadius={0.75} distanceFalloff={0.8} intensity={3.4} quality={p.aoQuality} halfRes depthAwareUpsampling color="#000000" /> : <></>}
        {p.dof ? <DepthOfField ref={dof} worldFocusDistance={8} worldFocusRange={6} bokehScale={1.8} resolutionScale={0.5} /> : <></>}
        {p.bloom ? <Bloom mipmapBlur intensity={0.55} luminanceThreshold={1.1} luminanceSmoothing={0.25} radius={0.72} /> : <></>}
        <Exposure value={1.3} />
        <ToneMapping mode={ToneMappingMode.AGX} />
        {/* AgX is deliberately flat: a gentle film-like grade on top */}
        <BrightnessContrast brightness={0.0} contrast={0.08} />
        <HueSaturation saturation={-0.04} />
        <ChromaticAberration offset={CA} radialModulation modulationOffset={0.35} />
        <SMAA />
        <Vignette offset={0.28} darkness={0.62} blendFunction={BlendFunction.NORMAL} />
        <Noise premultiply opacity={0.32} blendFunction={BlendFunction.SOFT_LIGHT} />
      </EffectComposer>
      {p.dof && <FocusDriver dof={dof} />}
    </>
  )
}
