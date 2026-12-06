import { useStore } from '../state/store'
import type { Progress } from '../preload'

const mb = (b: number) => (b / 1e6).toFixed(1)

export function Loader({ progress, error }: { progress: Progress; error: string | null }) {
  const ready = useStore((s) => s.ready)
  const pct = Math.round((progress.loaded / progress.total) * 100)
  const compiling = progress.phase !== 'critical' && !ready
  return (
    <div className={`loader ${ready ? 'loader--done' : ''}`} aria-hidden={ready}>
      <div className="loader__inner">
        <div className="loader__mark">✦</div>
        <h1 className="loader__title">The Midnight Rotunda</h1>
        <p className="loader__sub">a library at night</p>
        <div className="loader__bar"><span style={{ transform: `scaleX(${compiling ? 1 : progress.loaded / progress.total})` }} /></div>
        <p className="loader__bytes">
          {error ? `Could not load: ${error}` : compiling ? 'Lighting the lamps…' : `${mb(progress.loaded)} / ${mb(progress.total)} MB · ${pct}%`}
        </p>
      </div>
    </div>
  )
}
