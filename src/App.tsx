import * as THREE from 'three'
import { useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { Experience } from './Experience'
import { preload, type Progress } from './preload'
import { initScroll } from './camera/scroll'
import { SCROLL_HEIGHT } from './camera/path'
import { PRESETS, useStore } from './state/store'
import { Loader } from './ui/Loader'
import { TopBar } from './ui/TopBar'
import { WingTitle } from './ui/WingTitle'
import { IndexCard } from './ui/IndexCard'
import { Reader } from './ui/Reader'
import { Catalogue } from './ui/Catalogue'
import { Minimap } from './ui/Minimap'
import { Hints } from './ui/Hints'
import { HoverLabel } from './ui/HoverLabel'
import { setAudio } from './audio/ambience'

export default function App() {
  const [progress, setProgress] = useState<Progress>({ loaded: 0, total: 1, phase: 'critical' })
  const [assetsReady, setAssetsReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const quality = useStore((s) => s.quality)
  const audio = useStore((s) => s.audio)

  useEffect(() => {
    window.history.scrollRestoration = 'manual'
    window.scrollTo(0, 0)
    initScroll()
    preload(setProgress).then(() => setAssetsReady(true)).catch((e) => setError(String(e)))
  }, [])
  useEffect(() => { setAudio(audio) }, [audio])

  return (
    <>
      <div className="scroll-spacer" style={{ height: `calc(${SCROLL_HEIGHT}px + 100vh)` }} />
      <div className="stage">
        {assetsReady && (
          <Canvas
            dpr={[1, PRESETS[quality].dpr]}
            flat
            shadows={{ type: THREE.PCFShadowMap }}
            gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
            camera={{ fov: 50, near: 0.03, far: 140, position: [0, 1.62, 23] }}
          >
            <Experience />
          </Canvas>
        )}
      </div>
      <div className="ui">
        <TopBar />
        <WingTitle />
        <Minimap />
        <Hints />
        <HoverLabel />
        <IndexCard />
        <Reader />
        <Catalogue />
      </div>
      <Loader progress={progress} error={error} />
    </>
  )
}
