import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { BOOKS, bookById, wingOf } from '../content'
import { lockScroll } from '../camera/scroll'

/** The library index card shown while a book is held. */
export function IndexCard() {
  const id = useStore((s) => s.pulledBookId)
  const phase = useStore((s) => s.pullPhase)
  const set = useStore((s) => s.set)
  // The first time Chrome draws this card (rotated, with a wide soft shadow) it compiles GPU pipelines
  // for ~200 ms, which stalled the first book taken down. So a copy is drawn at 1% opacity under the
  // loading screen, and removed a moment after the library appears.
  const ready = useStore((s) => s.ready)
  const [warmed, setWarmed] = useState(false)
  useEffect(() => { if (!ready) return; const t = setTimeout(() => setWarmed(true), 1500); return () => clearTimeout(t) }, [ready])
  const warm = !warmed && !id
  const b = id ? bookById(id) : warm ? BOOKS[0] : undefined
  const visible = phase === 'held' && !!b
  useEffect(() => { lockScroll(phase !== 'idle') }, [phase])
  useEffect(() => {
    if (!visible) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set({ pullPhase: 'returning' })
      if (e.key === 'Enter' && b?.readable) set({ pullPhase: 'opening' })
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [visible, set])
  if (!b) return null
  let last = -1
  try { const p = JSON.parse(localStorage.getItem(`mr.pos.${b.id}`) ?? 'null'); if (p && (p.ch > 0 || p.col > 0)) last = p.ch } catch { /* none */ }
  return (
    <aside className={warm ? 'index-card is-visible index-card--warm' : `index-card ${visible ? 'is-visible' : ''}`} aria-hidden={!visible}>
      <div className="index-card__hole" />
      <div className="index-card__head">
        <span className="index-card__call">{wingOf(b.genre).name.toUpperCase()} · {b.id.slice(0, 3).toUpperCase()}-{String(b.pages).padStart(4, '0')}</span>
        {b.kind === 'original' ? <span className="index-card__stamp">Adult</span> : null}
      </div>
      <h2 className="index-card__title">{b.title}</h2>
      <dl className="index-card__fields">
        <div className="index-card__wide"><dt>Author</dt><dd>{b.author}</dd></div>
        {b.year ? <div><dt>Published</dt><dd>{b.year}</dd></div> : null}
        {b.series ? <div><dt>Series</dt><dd>{b.series}</dd></div> : null}
        <div><dt>Pages</dt><dd>{b.pages}</dd></div>
        {b.readable ? <div><dt>Chapters</dt><dd>{b.chapters.length}</dd></div> : null}
        {b.readable ? <div><dt>{b.kind === 'summary' ? 'Summary' : 'Reading'}</dt><dd>~{Math.max(1, Math.round(b.words / 220))} min</dd></div> : null}
        <div><dt>Shelved</dt><dd>{wingOf(b.genre).name}</dd></div>
      </dl>
      <p className="index-card__hook">{b.hook || (b.readable ? '' : 'A chapter-by-chapter summary of this novel is being prepared.')}</p>
      {b.tags.length ? <p className="index-card__tags">{b.tags.join(' · ')}</p> : null}
      <div className="index-card__actions">
        <button className="btn btn--solid" onClick={() => set({ pullPhase: 'opening' })} disabled={!visible || !b.readable}>
          {!b.readable ? 'Summary coming soon' : last >= 0 ? `Continue · ch. ${last + 1}` : 'Open'}
        </button>
        <button className="btn" onClick={() => set({ pullPhase: 'returning' })} disabled={!visible}>Back to the shelf</button>
      </div>
    </aside>
  )
}
