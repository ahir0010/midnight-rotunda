import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { shelves } from '../interaction/FeaturedShelves'
import { bookById } from '../content'

/** A small label for catalogued volumes under the cursor. */
export function HoverLabel() {
  const hovered = useStore((s) => s.hovered)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  useEffect(() => {
    const m = (e: PointerEvent) => setPos({ x: e.clientX, y: e.clientY })
    window.addEventListener('pointermove', m)
    return () => window.removeEventListener('pointermove', m)
  }, [])
  if (!hovered) return null
  const id = shelves.get(hovered.shelf)?.batch.bookIds[hovered.instance]
  const b = id ? bookById(id) : undefined
  return (
    <div className="hover-label" style={{ transform: `translate(${pos.x + 18}px, ${pos.y + 14}px)` }}>
      {b ? (<><em>{b.title}</em><span>{b.author}</span></>) : <span className="muted">Uncatalogued volume</span>}
    </div>
  )
}
