import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'
import { shelves } from '../interaction/FeaturedShelves'
import { bookById } from '../content'

/**
 * A small label for catalogued volumes under the cursor. It follows the pointer by setting its
 * transform directly (no React render per mouse move), and has no backdrop blur: a blurred backdrop
 * over the WebGL canvas had to be recomputed on every move, which made hovering stutter.
 */
export function HoverLabel() {
  const hovered = useStore((s) => s.hovered)
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef({ x: 0, y: 0 })
  useEffect(() => {
    let raf = 0
    const place = () => { raf = 0; if (ref.current) ref.current.style.transform = `translate(${last.current.x + 18}px, ${last.current.y + 14}px)` }
    const m = (e: PointerEvent) => { last.current = { x: e.clientX, y: e.clientY }; if (!raf) raf = requestAnimationFrame(place) }
    window.addEventListener('pointermove', m)
    return () => { window.removeEventListener('pointermove', m); cancelAnimationFrame(raf) }
  }, [])
  if (!hovered) return null
  const id = shelves.get(hovered.shelf)?.batch.bookIds[hovered.instance]
  const b = id ? bookById(id) : undefined
  const { x, y } = last.current
  return (
    <div className="hover-label" ref={ref} style={{ transform: `translate(${x + 18}px, ${y + 14}px)` }}>
      {b ? (
        <>
          <em>{b.title}</em>
          <span>{b.author}{b.year ? ` · ${b.year}` : ''}</span>
          {!b.readable && <span className="muted">Summary coming soon</span>}
        </>
      ) : <span className="muted">Uncatalogued volume</span>}
    </div>
  )
}
