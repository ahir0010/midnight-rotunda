import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { WINGS } from '../world/layout'

/** The huge serif genre title as you enter a wing. */
export function WingTitle() {
  const zone = useStore((s) => s.zone)
  const ready = useStore((s) => s.ready)
  const [shown, setShown] = useState<{ name: string; sub: string; key: number } | null>(null)
  useEffect(() => {
    if (!ready) return
    const w = WINGS.find((x) => x.id === zone)
    const name = w ? w.name : zone === 'rotunda' ? 'The Midnight Rotunda' : null
    if (!name) return
    setShown({ name, sub: w ? w.subtitle : 'Fantasy · Science Fiction', key: Date.now() })
    const t = setTimeout(() => setShown(null), 3600)
    return () => clearTimeout(t)
  }, [zone, ready])
  if (!shown) return null
  return (
    <div className="wing-title" key={shown.key} aria-live="polite">
      <div className="wing-title__name">{shown.name}</div>
      <div className="wing-title__sub">{shown.sub}</div>
    </div>
  )
}
