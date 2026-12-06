import { forwardRef, useMemo } from 'react'
import { Effect } from 'postprocessing'
import { Uniform } from 'three'

/** Scene-linear exposure, applied before tone mapping (so baked and real-time light scale together). */
class ExposureEffect extends Effect {
  constructor(exposure = 1) {
    super('Exposure', 'uniform float exposure;\nvoid mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { outputColor = vec4(inputColor.rgb * exposure, inputColor.a); }', {
      uniforms: new Map([['exposure', new Uniform(exposure)]]),
    })
  }
}

export const Exposure = forwardRef<ExposureEffect, { value: number }>(function Exposure({ value }, ref) {
  const effect = useMemo(() => new ExposureEffect(value), [value])
  return <primitive ref={ref} object={effect} dispose={null} />
})
