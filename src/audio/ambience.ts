/**
 * Ambient sound, synthesised with Web Audio (no audio files to license or download):
 *  - room tone: filtered brown noise with a slow swell
 *  - a distant tall-case clock ticking, with a soft chime on the minute
 *  - page turns, book pulls and shelving: short shaped noise bursts
 * Off by default; nothing plays until the visitor turns it on.
 */
let ctx: AudioContext | null = null
let master: GainNode | null = null
let on = false
let tickTimer: number | undefined

function noiseBuffer(c: AudioContext, seconds: number, brown = false) {
  const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate)
  const d = b.getChannelData(0)
  let last = 0
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1
    if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 } else d[i] = w
  }
  return b
}

function reverb(c: AudioContext) {
  const len = c.sampleRate * 3.2
  const ir = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2)
  }
  const conv = c.createConvolver()
  conv.buffer = ir
  return conv
}

let verb: ConvolverNode | null = null

function start() {
  ctx = new AudioContext()
  master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)
  verb = reverb(ctx)
  const wet = ctx.createGain(); wet.gain.value = 0.35
  verb.connect(wet).connect(master)
  // room tone
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx, 8, true)
  src.loop = true
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260
  const g = ctx.createGain(); g.gain.value = 0.22
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05
  const lfoG = ctx.createGain(); lfoG.gain.value = 0.06
  lfo.connect(lfoG).connect(g.gain)
  src.connect(lp).connect(g).connect(master)
  src.start(); lfo.start()
  // clock
  let n = 0
  tickTimer = window.setInterval(() => {
    if (!ctx || !on) return
    n++
    click(n % 2 ? 2400 : 2000, 0.05)
    if (n % 120 === 0) chime()
  }, 1000)
}

function click(freq: number, vol: number) {
  if (!ctx || !verb || !master) return
  const t = ctx.currentTime
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx, 0.03)
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 8
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
  s.connect(bp).connect(g)
  g.connect(verb)
  const dry = ctx.createGain(); dry.gain.value = 0.15
  g.connect(dry).connect(master)
  s.start(t)
}

function chime() {
  if (!ctx || !verb) return
  const t = ctx.currentTime
  for (const [f, d] of [[392, 0], [523.25, 0.9]] as const) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.03, t + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 3)
    o.connect(g).connect(verb); o.start(t + d); o.stop(t + d + 3.1)
  }
}

export function sfx(kind: 'page' | 'pull' | 'open' | 'shelve' | 'tap') {
  if (!on || !ctx || !master) return
  const t = ctx.currentTime
  const dur = { page: 0.38, pull: 0.5, open: 0.6, shelve: 0.3, tap: 0.12 }[kind]
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx, dur)
  const f = ctx.createBiquadFilter()
  f.type = kind === 'page' ? 'highpass' : 'bandpass'
  f.frequency.setValueAtTime(kind === 'page' ? 1800 : 700, t)
  if (kind === 'page') f.frequency.linearRampToValueAtTime(4200, t + dur)
  const g = ctx.createGain()
  const peak = { page: 0.16, pull: 0.08, open: 0.1, shelve: 0.12, tap: 0.08 }[kind]
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(peak, t + dur * 0.25)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  s.connect(f).connect(g).connect(master)
  if (verb) { const w = ctx.createGain(); w.gain.value = 0.3; g.connect(w).connect(verb) }
  s.start(t)
}

export function setAudio(enabled: boolean) {
  on = enabled
  if (enabled && !ctx) start()
  if (!ctx || !master) return
  if (enabled) ctx.resume()
  master.gain.cancelScheduledValues(ctx.currentTime)
  master.gain.linearRampToValueAtTime(enabled ? 0.9 : 0, ctx.currentTime + 0.6)
  void tickTimer
}
