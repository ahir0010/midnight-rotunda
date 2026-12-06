import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore, prefersReducedMotion } from '../state/store'
import { bookById, loadBookText, type BookMeta, type BookText } from '../content'
import { sfx } from '../audio/ambience'
import { CurlTurn, getCurl, mountCurl } from './curlTurn'

/** A turn in progress: the target spread is laid out (hidden) in the stage while the curl runs. */
interface Stage { dir: 1 | -1; to: Pos; key: number; grab: { x: number; y: number; id: number } | null }

/**
 * Two-page reader. Each chapter's text flows through CSS columns, one column per page, so long
 * chapters paginate like a real book. The first spread of every chapter shows the title page and
 * contents on the left; after that both pages carry text. Position (chapter + page) is remembered.
 */
const posKey = (id: string) => `mr.pos.${id}`
interface Pos { ch: number; col: number } // col: index of the first text column shown on the right page

/** Inline *italics* without injecting HTML. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*[^*]+\*)/g)
  return <>{parts.map((p, i) => (p.startsWith('*') && p.endsWith('*') && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em> : <Fragment key={i}>{p}</Fragment>))}</>
}

function ChapterFlow({ text, ch, kind }: { text: BookText; ch: number; kind?: BookMeta['kind'] }) {
  const c = text.chapters[ch]
  return (
    <>
      <p className="chapter__num">{kind === 'summary' ? 'Part' : 'Chapter'} {ch + 1}</p>
      <h2 className="chapter__title">{c.title}</h2>
      {c.paragraphs.map((p, i) => p === '***'
        ? <p key={i} className="scene-break" aria-hidden>⁂</p>
        : <p key={i} className={i === 0 ? 'dropcap' : ''}><Inline text={p} /></p>)}
      <p className="chapter__end" aria-hidden>❦</p>
    </>
  )
}

/** One page: a window onto column `col` of the chapter flow. */
function TextPage({ text, ch, col, side, book, folio }: { text: BookText; ch: number; col: number; side: 'left' | 'right'; book: BookMeta; folio: number }) {
  return (
    <section className={`page page--${side}`}>
      <header className="page__run">{side === 'left' ? book.author : book.title}</header>
      <div className="page__text">
        <div className="flow" style={{ transform: `translateX(calc(${-col} * (var(--colw) + var(--colgap))))` }}>
          <ChapterFlow text={text} ch={ch} kind={book.kind} />
        </div>
      </div>
      <footer className="page__folio">{folio}</footer>
    </section>
  )
}

function TocPage({ book, ch, onGo }: { book: BookMeta; ch: number; onGo?: (i: number) => void }) {
  return (
    <section className="page page--left">
      <header className="page__run">{book.author}</header>
      <div className="title-block">
        <h1>{book.title}</h1>
        <div className="rule"><span>✦</span></div>
        <p className="by">{book.author}</p>
        {book.kind === 'summary' && <p className="by-note">{book.words < 1500 ? 'A short summary' : 'A chapter-by-chapter summary'}{book.year ? ` · first published ${book.year}` : ''}{book.series ? ` · ${book.series}` : ''}</p>}
      </div>
      <h3 className="contents-head">Contents</h3>
      <ol className="contents">
        {book.chapters.map((c, i) => (
          <li key={i} className={i === ch ? 'is-current' : ''}>
            <button onClick={() => onGo?.(i)} tabIndex={onGo ? 0 : -1}><span className="num">{i + 1}</span><span className="t">{c.title}</span></button>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function Reader() {
  const open = useStore((s) => s.readerOpen)
  // the book is laid out (every chapter, hidden, to count pages) only once it is in hand, not while it
  // is coming off the shelf: that layout takes ~100–200 ms and would stall the take-down animation
  const phase = useStore((s) => s.pullPhase)
  const pulledId = useStore((s) => s.pulledBookId)
  // (a listed novel with no summary yet can't be opened, so there is nothing to lay out)
  const id = phase === 'pulling' || (pulledId && !bookById(pulledId)?.readable) ? null : pulledId
  const set = useStore((s) => s.set)
  const book = id ? bookById(id) : undefined
  const [text, setText] = useState<BookText | null>(null)
  const [pos, setPos] = useState<Pos>({ ch: 0, col: 0 })
  const [cols, setCols] = useState<number[]>([]) // columns per chapter (measured)
  const [single, setSingle] = useState(false)
  const [stage, setStage] = useState<Stage | null>(null)
  const [fade, setFade] = useState(0)
  const measure = useRef<HTMLDivElement>(null)
  const touch = useRef<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const spreadRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const turnRef = useRef<CurlTurn | null>(null)
  const queued = useRef<1 | -1 | null>(null)

  // load text (usually already prefetched while the book came off the shelf)
  useEffect(() => {
    setText(null); setCols([])
    if (!book) return
    let alive = true
    loadBookText(book.id).then((t) => { if (alive) setText(t) })
    try {
      const saved = JSON.parse(localStorage.getItem(posKey(book.id)) ?? 'null') as Pos | null
      setPos(saved && saved.ch < book.chapters.length ? saved : { ch: 0, col: 0 })
    } catch { setPos({ ch: 0, col: 0 }) }
    return () => { alive = false }
  }, [book])
  useEffect(() => { if (book && open) localStorage.setItem(posKey(book.id), JSON.stringify(pos)) }, [book, pos, open])

  // measure how many columns (pages) each chapter needs at the current size
  const [colw, setColw] = useState(0)
  const GAP = 80
  const remeasure = useCallback(() => {
    const m = measure.current
    if (!m || !text) return
    setSingle(window.innerWidth < 760)
    const w = Math.floor(m.clientWidth)
    if (w !== colw) { setColw(w); return } // re-run once the new column width is applied
    const flows = Array.from(m.querySelectorAll<HTMLDivElement>('.flow'))
    setCols(flows.map((f) => Math.max(1, Math.round((f.scrollWidth + GAP) / (w + GAP)))))
  }, [text, colw])
  useLayoutEffect(() => {
    if (!text) return
    remeasure()
  }, [text, colw, remeasure])
  useLayoutEffect(() => {
    if (!text) return
    const ro = new ResizeObserver(remeasure)
    if (measure.current) ro.observe(measure.current)
    document.fonts?.ready.then(remeasure)
    return () => ro.disconnect()
  }, [text, remeasure])

  const nCols = (ch: number) => cols[ch] ?? 1
  const nCh = book?.chapters.length ?? 0
  // Two-page spreads: spread 0 = [contents | col 0]; spread k = [col 2k-1 | col 2k] (pos.col = 2k).
  // Single page: one column per page (pos.col = that column).
  const next = (p: Pos): Pos | null => {
    if (single) return p.col + 1 < nCols(p.ch) ? { ch: p.ch, col: p.col + 1 } : p.ch + 1 < nCh ? { ch: p.ch + 1, col: 0 } : null
    const c = p.col === 0 ? 2 : p.col + 2
    if (c - 1 < nCols(p.ch)) return { ch: p.ch, col: c }
    return p.ch + 1 < nCh ? { ch: p.ch + 1, col: 0 } : null
  }
  const prev = (p: Pos): Pos | null => {
    if (single) return p.col > 0 ? { ch: p.ch, col: p.col - 1 } : p.ch > 0 ? { ch: p.ch - 1, col: nCols(p.ch - 1) - 1 } : null
    if (p.col > 0) return { ch: p.ch, col: p.col <= 2 ? 0 : p.col - 2 }
    if (p.ch === 0) return null
    const n = nCols(p.ch - 1)
    return { ch: p.ch - 1, col: n >= 2 ? 2 * Math.floor(n / 2) : 0 }
  }

  // the curl needs the text laid out, two pages and WebGL; otherwise (and for reduced motion) pages fade
  const canCurl = () => !!text && !single && !prefersReducedMotion() && !!getCurl()
  const go = (target: Pos | null, dir: 1 | -1, grab: Stage['grab'] = null) => {
    if (!target) return
    if (turnRef.current || stage) {
      // a turn is running: let it finish quickly and take this one next
      if (!grab && turnRef.current && !turnRef.current.dragging) { queued.current = dir; turnRef.current.hurry() }
      return
    }
    if (!canCurl()) {
      setPos(target); setFade((f) => f + 1); sfx('page')
      return
    }
    setStage({ dir, to: target, key: Date.now(), grab })
  }
  const goChapter = (i: number) => go({ ch: i, col: 0 }, i >= pos.ch ? 1 : -1)
  const close = () => set({ readerOpen: false, pullPhase: 'returning' })

  // start the curl once the target spread is laid out in the stage; tear it down in the commit that
  // shows the new spread, so the swap from WebGL back to the DOM happens within one frame
  useLayoutEffect(() => {
    if (!stage) { CurlTurn.hide(spreadRef.current); return }
    const spread = spreadRef.current, st = stageRef.current
    if (!spread || !st) { setStage(null); return }
    const t = new CurlTurn({
      dir: stage.dir, spread, stage: st, grab: stage.grab,
      onCommit: () => sfx('page'),
      onEnd: (committed) => {
        turnRef.current = null
        if (committed) setPos(stage.to)
        else queued.current = null
        setStage(null)
      },
    })
    turnRef.current = t
    if (import.meta.env.DEV) { const w = window as unknown as { __mr?: Record<string, unknown> }; (w.__mr ??= {}).lastPaintMs = t.paintMs }
    return () => { if (turnRef.current === t) { t.cancel(); turnRef.current = null } }
  }, [stage])
  // a queued turn starts as soon as the previous one has landed
  useEffect(() => {
    if (stage || !queued.current) return
    const d = queued.current
    queued.current = null
    go(d > 0 ? next(pos) : prev(pos), d)
  })
  // closing mid-turn drops the turn
  useEffect(() => { if (!open && stage) { queued.current = null; setStage(null) } }, [open, stage])
  // reduced motion (or no WebGL): a short fade instead of the curl
  useLayoutEffect(() => {
    if (!fade || !spreadRef.current) return
    for (const p of Array.from(spreadRef.current.querySelectorAll(':scope > .page'))) {
      p.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
    }
  }, [fade])
  // the curl canvas lives in the reader; compile its shaders while the book opens
  useEffect(() => {
    if (open && rootRef.current) mountCurl(rootRef.current)
    if (import.meta.env.DEV) {
      // scripts/curl-test.mjs compares a painted page with the DOM page
      const w = window as unknown as { __mr?: Record<string, unknown> }
      ;(w.__mr ??= {}).paintPage = async (side: 'left' | 'right') => {
        const { rasterizePage } = await import('./pageRaster')
        const el = spreadRef.current!.querySelector<HTMLElement>(`:scope > .page--${side}`)!
        const c = document.createElement('canvas')
        const box = rasterizePage(el, c, side, spreadRef.current!.querySelector<HTMLElement>(':scope > .gutter'))
        return { box, url: c.toDataURL('image/png') }
      }
    }
  }, [open, book])

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); go(next(pos), 1) }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(prev(pos), -1) }
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  // drag from the outer edge of a page (Apple Books style); a tap there turns the page
  const edgeDown = (dir: 1 | -1) => (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    go(dir > 0 ? next(pos) : prev(pos), dir, { x: e.clientX, y: e.clientY, id: e.pointerId })
  }

  if (!book) return null
  const folioBase = (ch: number) => cols.slice(0, ch).reduce((a, b) => a + b, 0) + ch * (single ? 0 : 1) + 1
  const renderSpread = (p: Pos, live = true) => {
    if (!text) return (<><section className="page page--left"><p className="loading">Turning to the first page…</p></section><section className="page page--right" /></>)
    if (single) return <TextPage text={text} ch={p.ch} col={p.col} side="right" book={book} folio={folioBase(p.ch) + p.col} />
    const f = folioBase(p.ch)
    return p.col === 0
      ? (<><TocPage book={book} ch={p.ch} onGo={live ? goChapter : undefined} /><TextPage text={text} ch={p.ch} col={0} side="right" book={book} folio={f + 1} /></>)
      : (<><TextPage text={text} ch={p.ch} col={p.col - 1} side="left" book={book} folio={f + p.col} /><TextPage text={text} ch={p.ch} col={p.col} side="right" book={book} folio={f + p.col + 1} /></>)
  }
  const totalPages = cols.reduce((a, b) => a + b, 0)
  const here = folioBase(pos.ch) + pos.col + (single ? 0 : 1) // folio of the right-hand page
  return (
    <div
      className={`reader ${open ? 'is-open' : ''} ${single ? 'is-single' : ''}`}
      style={{ ['--colw' as string]: `${colw}px`, ['--colgap' as string]: `${GAP}px` }}
      aria-hidden={!open}
      ref={rootRef}
      // single-page (narrow) layout: swipe anywhere; the two-page spread turns from its edges instead
      onPointerDown={(e) => { touch.current = single ? e.clientX : null }}
      onPointerUp={(e) => {
        if (touch.current === null) return
        const dx = e.clientX - touch.current
        touch.current = null
        if (Math.abs(dx) > 60) dx < 0 ? go(next(pos), 1) : go(prev(pos), -1)
      }}
    >
      <div className="spread" ref={spreadRef} style={{ ['--cover' as string]: book.cover.color }}>
        {renderSpread(pos)}
        <div className="gutter" />
        {!single && text && (
          <>
            <div className="edge edge--left" onPointerDown={edgeDown(-1)} hidden={!prev(pos)} />
            <div className="edge edge--right" onPointerDown={edgeDown(1)} hidden={!next(pos)} />
          </>
        )}
        {stage && <div className="spread__stage" ref={stageRef} aria-hidden key={stage.key}>{renderSpread(stage.to, false)}</div>}
      </div>
      {/* hidden measuring copies of every chapter at the real page size */}
      {text && (
        <div className="spread spread--measure" aria-hidden>
          <section className="page page--right">
            <div className="page__text" ref={measure}>
              {text.chapters.map((_, i) => <div className="flow" key={i}><ChapterFlow text={text} ch={i} kind={book.kind} /></div>)}
            </div>
          </section>
        </div>
      )}
      <div className="reader__bar">
        <button className="btn" onClick={() => go(prev(pos), -1)} disabled={!prev(pos)} aria-label="Previous page">←</button>
        <span className="reader__pos">
          {book.chapters[pos.ch]?.title} · {text && totalPages ? `p. ${here} of ${totalPages + (single ? 0 : book.chapters.length)}` : '…'}
        </span>
        <button className="btn" onClick={() => go(next(pos), 1)} disabled={!next(pos)} aria-label="Next page">→</button>
        <button className="btn btn--solid" onClick={close}>Back to the shelf</button>
      </div>
    </div>
  )
}
