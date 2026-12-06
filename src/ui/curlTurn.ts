import * as THREE from 'three'
import { PageCurl, type TurnGeometry } from './PageCurl'
import { rasterizePage, snapBox } from './pageRaster'

/**
 * One page turn: paints the three faces, then drives the curl from a drag or an automatic animation.
 * The Reader owns the DOM (current spread + a hidden "stage" spread laid out at the target position)
 * and commits the new position when `onEnd(true)` fires.
 */

let inst: PageCurl | null | undefined
let warmed = false
/** The shared curl renderer (one WebGL context for the app's lifetime), or null without WebGL. */
export function getCurl(): PageCurl | null {
  if (inst === undefined) {
    try {
      const c = document.createElement('canvas')
      c.className = 'curl'
      c.setAttribute('aria-hidden', 'true')
      inst = new PageCurl(c)
    } catch { inst = null }
  }
  return inst
}
/** Attach the canvas to the reader and compile the shaders behind the scenes. */
export function mountCurl(parent: HTMLElement) {
  const curl = getCurl()
  if (!curl) return
  if (curl.canvas.parentElement !== parent) parent.appendChild(curl.canvas)
  if (!warmed) {
    warmed = true
    const r = curl.canvas.getBoundingClientRect()
    curl.resize(Math.max(1, r.width), Math.max(1, r.height))
    curl.prewarm()
  }
}

const AUTO_MS = 800
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3)

export interface TurnSetup {
  dir: 1 | -1
  spread: HTMLElement // the live spread (current pages)
  stage: HTMLElement // hidden spread laid out at the target position
  grab: { x: number; y: number; id: number } | null // pointer that started a drag, or null for an automatic turn
  onCommit: () => void // the turn is going through (play the sound)
  onEnd: (committed: boolean) => void
}

export class CurlTurn {
  private curl: PageCurl
  private g: TurnGeometry
  private C = new THREE.Vector2()
  private D = new THREE.Vector2()
  private raf = 0
  private anim: { from: THREE.Vector2; to: THREE.Vector2; k: number; dur: number; arch: number; ease: (k: number) => number; commit: boolean } | null = null
  private last = 0
  private drag: { off: THREE.Vector2; vx: number; t: number; px: number; moved: number; t0: number } | null = null
  private done = false
  private shown = false
  private lifted: 'left' | 'right'
  /** Milliseconds spent painting the faces (for tuning). */
  readonly paintMs: number

  constructor(private s: TurnSetup) {
    const curl = getCurl()!
    this.curl = curl
    const { dir, spread, stage } = s
    const lifted = dir > 0 ? 'right' : 'left', other = dir > 0 ? 'left' : 'right'
    this.lifted = lifted
    const front = spread.querySelector<HTMLElement>(`:scope > .page--${lifted}`)!
    const back = stage.querySelector<HTMLElement>(`.page--${other}`)!
    const under = stage.querySelector<HTMLElement>(`.page--${lifted}`)!
    const gutter = spread.querySelector<HTMLElement>(':scope > .gutter')
    const t0 = performance.now()
    rasterizePage(front, curl.canvases.front, lifted, gutter)
    rasterizePage(back, curl.canvases.back, other, gutter)
    rasterizePage(under, curl.canvases.under, lifted, gutter)
    this.paintMs = performance.now() - t0

    const box = snapBox(front)
    this.g = { dir, spineX: dir > 0 ? box.x : box.x + box.w, bottomY: box.y + box.h, pw: box.w, ph: box.h }
    const r = curl.canvas.getBoundingClientRect()
    curl.resize(r.width, r.height)
    curl.begin(this.g)
    const { pw, ph } = this.g

    if (s.grab) {
      const p = this.toPage(s.grab.x, s.grab.y)
      // grab near a corner and the corner comes with you; elsewhere along the edge, that height
      this.C.set(pw, p.y < ph * 0.28 ? 0 : p.y > ph * 0.72 ? ph : p.y)
      this.D.copy(this.C)
      this.drag = { off: this.C.clone().sub(p), vx: 0, t: performance.now(), px: p.x, moved: 0, t0: performance.now() }
      window.addEventListener('pointermove', this.onMove)
      window.addEventListener('pointerup', this.onUp)
      window.addEventListener('pointercancel', this.onUp)
    } else {
      this.C.set(pw, ph * 0.06)
      this.D.copy(this.C)
      this.auto()
      s.onCommit()
    }
    this.draw()
    if (!this.raf) this.raf = requestAnimationFrame(this.tick)
  }

  private toPage(x: number, y: number) {
    return new THREE.Vector2(this.g.dir * (x - this.g.spineX), this.g.bottomY - y)
  }

  private draw() {
    const { D, progress } = this.curl.pose(this.C, this.D)
    // the WebGL page replaces the DOM one only once it moves (the canvas text is a shade lighter)
    if (!this.shown && progress > 0) {
      this.shown = true
      this.curl.canvas.classList.add('is-on')
      this.s.spread.dataset.lift = this.lifted
    }
    this.D.copy(D)
    this.curl.render()
  }

  /** The automatic turn: the lower corner lifts and travels over on a gentle arch. */
  private auto() {
    const { pw, ph } = this.g
    this.anim = { from: this.D.clone(), to: new THREE.Vector2(-pw, this.C.y), k: 0, dur: AUTO_MS, arch: ph * 0.26, ease: easeInOut, commit: true }
  }

  private settle(commit: boolean) {
    const { pw } = this.g
    const to = commit ? new THREE.Vector2(-pw, this.C.y) : this.C.clone()
    const dist = this.D.distanceTo(to) / (2 * pw)
    this.anim = { from: this.D.clone(), to, k: 0, dur: (commit ? 160 : 140) + (commit ? 420 : 320) * dist, arch: 0, ease: easeOut, commit }
    if (commit) this.s.onCommit()
  }

  /** Another turn was asked for: finish this one quickly. */
  hurry() {
    if (!this.anim) return
    const remaining = (1 - this.anim.k) * this.anim.dur
    if (remaining > 150) { this.anim.dur = 150 / (1 - this.anim.k); }
  }

  get dragging() { return !!this.drag }

  private onMove = (e: PointerEvent) => {
    if (!this.drag || (this.s.grab && e.pointerId !== this.s.grab.id)) return
    const p = this.toPage(e.clientX, e.clientY)
    const now = performance.now(), dt = Math.max(1, now - this.drag.t)
    this.drag.vx = this.drag.vx * 0.5 + ((p.x - this.drag.px) / dt) * 0.5
    this.drag.moved += Math.abs(p.x - this.drag.px)
    this.drag.t = now; this.drag.px = p.x
    this.D.copy(p).add(this.drag.off)
    if (!this.raf) this.raf = requestAnimationFrame(this.tick)
  }

  private onUp = (e: PointerEvent) => {
    if (!this.drag || (this.s.grab && e.pointerId !== this.s.grab.id)) return
    const { vx, moved, t0, t } = this.drag
    this.unlisten()
    this.drag = null
    const stale = performance.now() - t > 120 // held still before letting go: no flick
    const v = stale ? 0 : vx
    if (moved < 6 && performance.now() - t0 < 400) { this.auto(); this.s.onCommit() } // a tap on the edge turns the page
    else this.settle(v < -0.45 ? true : v > 0.45 ? false : this.D.x < this.g.pw * 0.25)
    if (!this.raf) this.raf = requestAnimationFrame(this.tick)
  }

  private unlisten() {
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.onUp)
  }

  private tick = (now: number) => {
    this.raf = 0
    if (this.done) return
    const slow = import.meta.env.DEV ? ((window as unknown as { __mr?: { curlSlow?: number } }).__mr?.curlSlow ?? 1) : 1 // tests: slow motion
    const dt = (this.last ? Math.min(50, now - this.last) : 16) / slow
    this.last = now
    const a = this.anim
    if (a) {
      a.k = Math.min(1, a.k + dt / a.dur)
      const e = a.ease(a.k)
      this.D.lerpVectors(a.from, a.to, e)
      this.D.y += a.arch * Math.sin(e * Math.PI)
    }
    this.draw()
    if (a && a.k >= 1) { this.finish(a.commit); return }
    if (this.anim || this.drag) this.raf = requestAnimationFrame(this.tick)
  }

  private finish(commit: boolean) {
    this.done = true
    this.s.onEnd(commit)
  }

  /** Remove the overlay. Call in the same commit that shows the new spread, so nothing flashes. */
  static hide(spread: HTMLElement | null) {
    getCurl()?.canvas.classList.remove('is-on')
    if (spread) delete spread.dataset.lift
  }

  cancel() {
    this.done = true
    cancelAnimationFrame(this.raf)
    this.unlisten()
  }
}
