import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { BOOKS, wingOf } from '../content'
import { WINGS } from '../world/layout'
import { stops } from '../camera/path'
import { flyToStop } from '../camera/scroll'

export function goToBook(bookId: string) {
  const s = useStore.getState()
  const b = BOOKS.find((x) => x.id === bookId)
  if (!b) return
  const idx = stops.findIndex((st) => st.id === b.genre)
  const fly = () => {
    useStore.getState().set({ focusBookId: bookId, roam: false })
    flyToStop(idx, () => setTimeout(() => {
      if (useStore.getState().focusBookId === bookId) useStore.getState().set({ focusBookId: null })
    }, 3200))
  }
  if (s.pullPhase !== 'idle') {
    s.set({ readerOpen: false, pullPhase: 'returning' })
    const unsub = useStore.subscribe((st) => { if (st.pullPhase === 'idle') { unsub(); fly() } })
  } else fly()
}

/** Searchable card catalogue. Choosing a book flies to its shelf and makes its spine pulse. */
export function Catalogue() {
  const open = useStore((s) => s.catalogueOpen)
  const set = useStore((s) => s.set)
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) { setQ(''); setTimeout(() => input.current?.focus(), 50) } }, [open])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') set({ catalogueOpen: false }) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, set])
  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    return BOOKS.filter((b) => !t || [b.title, b.author, b.hook, wingOf(b.genre).name, ...b.tags].some((f) => f.toLowerCase().includes(t)))
  }, [q])
  if (!open) return null
  return (
    <div className="catalogue" role="dialog" aria-modal="true" aria-label="Catalogue" onClick={(e) => { if (e.target === e.currentTarget) set({ catalogueOpen: false }) }}>
      <div className="catalogue__panel">
        <header>
          <h2>The Catalogue</h2>
          <button className="btn btn--icon" onClick={() => set({ catalogueOpen: false })} aria-label="Close">✕</button>
        </header>
        <input ref={input} className="catalogue__search" placeholder="Search title, author, wing or theme…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="catalogue__list">
          {WINGS.map((w) => {
            const list = results.filter((b) => b.genre === w.id)
            if (!list.length) return null
            return (
              <section key={w.id}>
                <h3><span style={{ background: w.accent }} />{w.name}</h3>
                {list.map((b) => (
                  <button key={b.id} className="catalogue__item" onClick={() => { set({ catalogueOpen: false }); goToBook(b.id) }}>
                    <span className="swatch" style={{ background: b.cover.color, borderColor: b.cover.foil }} />
                    <span className="meta">
                      <strong>{b.title}</strong>
                      <em>{b.author} · {b.pages} pp.</em>
                      <span className="hook">{b.hook}</span>
                    </span>
                  </button>
                ))}
              </section>
            )
          })}
          {!results.length && <p className="catalogue__empty">No volumes match “{q}”.</p>}
        </div>
      </div>
    </div>
  )
}
