import * as THREE from 'three'
import { asset } from './url'

/**
 * Byte-accurate preloader. Streams every asset with fetch(), keeps the bytes as blob URLs, and
 * redirects three.js loaders to them, so nothing is downloaded twice and progress is real.
 */
interface Entry { url: string; bytes: number }
const blobs = new Map<string, string>()
const abs = (u: string) => new URL(u, location.href).href

THREE.DefaultLoadingManager.setURLModifier((url) => blobs.get(abs(url)) ?? url)

export interface Progress { loaded: number; total: number; phase: 'critical' | 'background' | 'done' }
type Listener = (p: Progress) => void

async function fetchAll(list: Entry[], onBytes: (n: number) => void, concurrency = 6) {
  const queue = [...list]
  const worker = async () => {
    while (queue.length) {
      const e = queue.shift()!
      if (blobs.has(abs(e.url))) { onBytes(e.bytes); continue }
      const res = await fetch(e.url)
      if (!res.ok || !res.body) throw new Error(`${res.status} ${e.url}`)
      const reader = res.body.getReader()
      const chunks: Uint8Array[] = []
      let got = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value); got += value.length; onBytes(value.length)
      }
      if (got < e.bytes) onBytes(e.bytes - got) // compressed transfer: count the declared size
      const type = res.headers.get('content-type') ?? ''
      blobs.set(abs(e.url), URL.createObjectURL(new Blob(chunks as BlobPart[], { type })))
      waiters.get(abs(e.url))?.resolve()
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
}

let backgroundDone: Promise<void> | null = null
const waiters = new Map<string, { p: Promise<void>; resolve: () => void }>()
/** Resolves once `url` has been fetched by the preloader (immediately if it is not in the manifest). */
export function whenLoaded(url: string) {
  const k = abs(url)
  if (blobs.has(k) || !known.has(k)) return Promise.resolve()
  let w = waiters.get(k)
  if (!w) { let resolve!: () => void; const p = new Promise<void>((r) => (resolve = r)); w = { p, resolve }; waiters.set(k, w) }
  return w.p
}
const known = new Set<string>()
export const whenBackgroundLoaded = () => backgroundDone ?? Promise.resolve()

export async function preload(onProgress: Listener) {
  const manifest: { critical: Entry[]; background: Entry[] } = await (await fetch(asset('assets/preload.json'))).json()
  // manifest URLs are root-relative ('/assets/…'): resolve them under the site's base path
  for (const e of [...manifest.critical, ...manifest.background]) e.url = asset(e.url)
  try {
    const r = await fetch(asset('assets/baked/lightmaps.json'))
    if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) (window as unknown as { __bakedManifest?: unknown }).__bakedManifest = await r.json()
  } catch { /* no bake: procedural lighting */ }
  for (const e of [...manifest.critical, ...manifest.background]) known.add(abs(e.url))
  const total = manifest.critical.reduce((a, b) => a + b.bytes, 0)
  let loaded = 0
  let last = 0
  const tick = (n: number) => {
    loaded += n
    const now = performance.now()
    if (now - last > 50 || loaded >= total) { last = now; onProgress({ loaded: Math.min(loaded, total), total, phase: 'critical' }) }
  }
  await fetchAll(manifest.critical, tick)
  onProgress({ loaded: total, total, phase: 'background' })
  backgroundDone = fetchAll(manifest.background, () => {}, 3)
  return manifest
}
