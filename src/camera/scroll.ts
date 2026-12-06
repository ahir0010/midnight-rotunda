import Lenis from 'lenis'
import { SCROLL_HEIGHT, stops } from './path'
import { prefersReducedMotion } from '../state/store'

let lenis: Lenis | null = null

export function initScroll() {
  if (lenis) return lenis
  lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 0.9, smoothWheel: true, syncTouch: true, syncTouchLerp: 0.08, autoRaf: false })
  return lenis
}
export const getLenis = () => lenis
export const scrollY = () => (lenis ? lenis.scroll : window.scrollY)
export const maxScroll = () => SCROLL_HEIGHT

/** Fly along the path to a stop. Long trips take longer, but never more than ~4s. */
export function flyToStop(index: number, onDone?: () => void) {
  const s = stops[index]
  if (!lenis || !s) return
  const dist = Math.abs(lenis.scroll - s.scroll)
  const reduced = prefersReducedMotion()
  const duration = reduced ? 0.8 : Math.min(1.4 + dist / 4000, 4.2)
  lenis.start()
  lenis.scrollTo(s.scroll, { duration, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), onComplete: () => onDone?.() , force: true })
}
export function lockScroll(lock: boolean) {
  if (!lenis) return
  if (lock) lenis.stop(); else lenis.start()
}

// test hooks for the screenshot script (dev builds only)
if (import.meta.env.DEV) {
  ;(window as unknown as Record<string, unknown>).__mr = {
    get lenis() { return lenis },
    stops,
    jump(y: number) { lenis?.scrollTo(y, { immediate: true, force: true }) },
  }
}
