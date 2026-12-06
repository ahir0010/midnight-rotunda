import { create } from 'zustand'

export type Quality = 'high' | 'medium' | 'low'

export interface QualityPreset {
  dpr: number
  ao: boolean
  dof: boolean
  bloom: boolean
  volumetrics: boolean
  shadows: number // shadow map size, 0 = off
  aoQuality: 'low' | 'medium' | 'high' | 'ultra'
}
export const PRESETS: Record<Quality, QualityPreset> = {
  high: { dpr: 2, ao: true, dof: true, bloom: true, volumetrics: true, shadows: 4096, aoQuality: 'high' },
  medium: { dpr: 1.5, ao: true, dof: false, bloom: true, volumetrics: false, shadows: 2048, aoQuality: 'medium' },
  low: { dpr: 1, ao: false, dof: false, bloom: true, volumetrics: false, shadows: 1024, aoQuality: 'low' },
}

export interface HoverInfo { shelf: string; instance: number }

interface State {
  ready: boolean
  stopIndex: number
  dwelling: boolean
  zone: string // 'vestibule' | 'rotunda' | wing id
  hovered: HoverInfo | null
  armed: HoverInfo | null // touch: first tap
  pulledBookId: string | null
  pullPhase: 'idle' | 'pulling' | 'held' | 'opening' | 'open' | 'returning'
  readerOpen: boolean
  catalogueOpen: boolean
  focusBookId: string | null
  quality: Quality
  autoQuality: boolean
  roam: boolean
  audio: boolean
  progress: number // 0..1 along path
  bakedGroups: string[] // bake groups whose lightmaps are live
  set: (p: Partial<State>) => void
}

const savedQuality = (localStorage.getItem('mr.quality') as Quality | null) ?? 'high'

export const useStore = create<State>((set) => ({
  ready: false,
  stopIndex: 0,
  dwelling: true,
  zone: 'vestibule',
  hovered: null,
  armed: null,
  pulledBookId: null,
  pullPhase: 'idle',
  readerOpen: false,
  catalogueOpen: false,
  focusBookId: null,
  quality: savedQuality,
  autoQuality: localStorage.getItem('mr.autoQuality') !== '0',
  roam: false,
  audio: false,
  progress: 0,
  bakedGroups: [],
  set: (p) => set(p),
}))

useStore.subscribe((s, prev) => {
  if (s.quality !== prev.quality) localStorage.setItem('mr.quality', s.quality)
  if (s.autoQuality !== prev.autoQuality) localStorage.setItem('mr.autoQuality', s.autoQuality ? '1' : '0')
})

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
