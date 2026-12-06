import { useStore } from '../state/store'
import { STOPS } from '../world/layout'

export function Hints() {
  const progress = useStore((s) => s.progress)
  const ready = useStore((s) => s.ready)
  const roam = useStore((s) => s.roam)
  const dwelling = useStore((s) => s.dwelling)
  const stopIndex = useStore((s) => s.stopIndex)
  const pull = useStore((s) => s.pullPhase)
  if (!ready || pull !== 'idle') return null
  let text = ''
  if (roam) text = 'W A S D to walk · mouse to look · Shift to hurry · F to return to the guided walk'
  else if (progress < 0.002) text = 'Scroll to walk in · drag to look around · F to roam freely'
  else if (dwelling && stopIndex >= 2) text = 'Hover a spine · click to take it down · ' + (stopIndex < STOPS.length - 1 ? 'keep scrolling for the next wing' : 'scroll back to return to the rotunda')
  if (!text) return null
  return <div className="hint" key={text}>{text}</div>
}
