import type { GenreId } from '../world/layout'
import { WINGS } from '../world/layout'
import catalogue from './catalogue.generated.json'
import { asset } from '../url'

/**
 * Books are authored as Markdown in src/content/books/*.md (see scripts/build-books.mjs).
 * The site bundles only this small catalogue (metadata + table of contents); the text of each book
 * lives in public/books/<id>.json and is fetched when the book is taken off the shelf.
 */
export interface BookMeta {
  id: string
  title: string
  author: string
  genre: GenreId
  hook: string
  tags: string[]
  pages: number
  cover: { color: string; foil: string; material: 'leather' | 'cloth' }
  chapters: { title: string }[]
  words: number
  /** 'summary': a chapter-by-chapter summary of a real novel; 'original': a story written for the library */
  kind: 'summary' | 'original'
  /** false while a listed real book has no summary written yet (shelved, but can't be opened) */
  readable: boolean
  year?: number
  series?: string
  /** content hash: the text URL changes whenever the book is edited, so it can be cached forever */
  v: string
}
export type Book = BookMeta
export interface BookText { id: string; chapters: { title: string; paragraphs: string[] }[] }

export const BOOKS: BookMeta[] = (catalogue as BookMeta[]).slice().sort((a, b) => a.title.localeCompare(b.title))
export const bookById = (id: string) => BOOKS.find((b) => b.id === id)
export const booksInWing = (g: GenreId) => BOOKS.filter((b) => b.genre === g)
export const wingOf = (g: GenreId) => WINGS.find((w) => w.id === g)!

/** Physical size of a catalogued volume (metres). */
export function bookSize(b: BookMeta) {
  // tome-sized, like every book in the library (see TOME_H / TOME_T in world/shelves.ts)
  // thickness grows with the page count (real novels run 150 to 1,400 pages), capped for doorstoppers
  const thick = (0.03 + Math.min(b.pages, 1400) * 0.00005) * 1.9
  return { w: 0.158 * 1.5, h: 0.238 * 1.5, t: thick }
}

// ---- lazy text ----
const texts = new Map<string, Promise<BookText>>()
/** Fetch a book's text once (cached in memory and by the browser's HTTP cache). */
export function loadBookText(id: string): Promise<BookText> {
  // a listed novel with no summary written yet has no text: an empty book, not a failed fetch
  if (bookById(id) && !bookById(id)!.readable) return Promise.resolve({ id, chapters: [] })
  let p = texts.get(id)
  if (!p) {
    const v = bookById(id)?.v ?? '0'
    p = fetch(asset(`books/${id}.json?v=${v}`), { cache: 'force-cache' }).then((r) => {
      if (!r.ok) throw new Error(`${r.status} /books/${id}.json`)
      return r.json() as Promise<BookText>
    })
    p.catch(() => texts.delete(id))
    texts.set(id, p)
  }
  return p
}
/** Fetch a book's text ahead of time (books without a written summary have none to fetch). */
export const prefetchBook = (id: string) => { if (bookById(id)?.readable) void loadBookText(id).catch(() => {}) }
