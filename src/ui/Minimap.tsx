import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'
import { WINGS, ROTUNDA, WING, WING_END, VESTIBULE } from '../world/layout'
import { stops } from '../camera/path'
import { flyToStop } from '../camera/scroll'
import { cameraPose } from './cameraPose'

const S = 2.4 // px per metre
const C = 80

/** Floor plan with a compass needle; click a wing to walk there. */
export function Minimap() {
  const ready = useStore((s) => s.ready)
  const zone = useStore((s) => s.zone)
  const me = useRef<SVGGElement>(null)
  useEffect(() => {
    let raf = 0
    const loop = () => {
      const p = cameraPose
      if (me.current) me.current.setAttribute('transform', `translate(${C + p.x * S} ${C + p.z * S}) rotate(${(-p.yaw * 180) / Math.PI})`)
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [])
  if (!ready) return null
  const wingRect = (a: number) => {
    const deg = (-a * 180) / Math.PI
    return `translate(${C} ${C}) rotate(${deg})`
  }
  return (
    <div className="minimap" aria-label="Map">
      <svg viewBox={`0 0 ${C * 2} ${C * 2}`} width={C * 2} height={C * 2}>
        <g className="mm-n"><text x={C} y={10} textAnchor="middle">N</text></g>
        <g transform={wingRect(0)}>
          <rect x={-VESTIBULE.halfWidth * S} y={ROTUNDA.radius * S} width={VESTIBULE.halfWidth * 2 * S} height={(VESTIBULE.end - ROTUNDA.radius) * S} className={`mm-room ${zone === 'vestibule' ? 'is-here' : ''}`} />
        </g>
        {WINGS.map((w, i) => (
          <g key={w.id} transform={wingRect(w.angle)} className="mm-wing" onClick={() => flyToStop(stops.findIndex((s) => s.id === w.id))}>
            <rect x={-WING.halfWidth * S} y={WING.start * S - 2} width={WING.halfWidth * 2 * S} height={(WING_END - WING.start + 2 / S) * S} className={`mm-room ${zone === w.id ? 'is-here' : ''}`} />
            <text x={0} y={(WING_END + 3.2) * S} textAnchor="middle" transform={`rotate(${(w.angle * 180) / Math.PI} 0 ${(WING_END + 3.2) * S})`}>{i + 1}</text>
            <title>{w.name}</title>
          </g>
        ))}
        <circle cx={C} cy={C} r={ROTUNDA.radius * S} className={`mm-room ${zone === 'rotunda' ? 'is-here' : ''}`} onClick={() => flyToStop(1)} />
        <circle cx={C} cy={C} r={ROTUNDA.balconyInner * S} className="mm-line" />
        <g ref={me}>
          <path d="M0 0 L-9 -22 A24 24 0 0 1 9 -22 Z" className="mm-cone" />
          <circle r={2.6} className="mm-me" />
        </g>
      </svg>
    </div>
  )
}
