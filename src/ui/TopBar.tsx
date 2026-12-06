import { useState } from 'react'
import { useStore, type Quality } from '../state/store'
import { stops } from '../camera/path'
import { WINGS } from '../world/layout'

export function placeName(zone: string, stopIndex: number, dwelling: boolean) {
  const w = WINGS.find((x) => x.id === zone)
  if (w) return w.name
  if (zone === 'vestibule') return dwelling && stopIndex === 0 ? 'The Great Doors' : 'The Vestibule'
  return stops[1].label
}

export function TopBar() {
  const zone = useStore((s) => s.zone)
  const stopIndex = useStore((s) => s.stopIndex)
  const dwelling = useStore((s) => s.dwelling)
  const progress = useStore((s) => s.progress)
  const quality = useStore((s) => s.quality)
  const auto = useStore((s) => s.autoQuality)
  const roam = useStore((s) => s.roam)
  const audio = useStore((s) => s.audio)
  const set = useStore((s) => s.set)
  const [menu, setMenu] = useState(false)
  const choose = (q: Quality | 'auto') => {
    if (q === 'auto') set({ autoQuality: true })
    else set({ quality: q, autoQuality: false })
    setMenu(false)
  }
  return (
    <>
      <div className="progress-line"><span style={{ transform: `scaleX(${progress})` }} /></div>
      <header className="topbar">
        <div className="brand">The Midnight Rotunda</div>
        <div className="place" key={placeName(zone, stopIndex, dwelling)}>{placeName(zone, stopIndex, dwelling)}</div>
        <nav className="actions">
          <button className="btn" onClick={() => set({ catalogueOpen: true })}>Catalogue</button>
          <button className={`btn ${roam ? 'btn--on' : ''}`} onClick={() => set({ roam: !roam })} title="Free roam (F)">{roam ? 'Guided walk' : 'Roam'}</button>
          <button className={`btn btn--icon ${audio ? 'btn--on' : ''}`} onClick={() => set({ audio: !audio })} aria-label={audio ? 'Turn sound off' : 'Turn sound on'} title="Ambient sound">
            {audio ? '♪' : '♪̸'}
          </button>
          <div className="menu-wrap">
            <button className="btn" onClick={() => setMenu(!menu)} aria-expanded={menu}>{auto ? 'Auto' : quality[0].toUpperCase() + quality.slice(1)}</button>
            {menu && (
              <div className="menu" role="menu">
                {(['auto', 'high', 'medium', 'low'] as const).map((q) => (
                  <button key={q} role="menuitemradio" aria-checked={q === 'auto' ? auto : !auto && quality === q} className={(q === 'auto' ? auto : !auto && quality === q) ? 'is-on' : ''} onClick={() => choose(q)}>
                    {q[0].toUpperCase() + q.slice(1)}
                    <small>{{ auto: 'adapts to your frame rate', high: 'all effects, 2× resolution', medium: 'no depth of field or light shafts', low: 'no ambient occlusion, 1× resolution' }[q]}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </nav>
      </header>
    </>
  )
}
