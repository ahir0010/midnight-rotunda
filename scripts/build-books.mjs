// Turns src/content/books/*.md into
//   src/content/catalogue.generated.json  – small metadata index bundled with the site (titles, hooks, TOC)
//   public/books/<id>.json                – the full text, fetched only when a book is opened
// Runs automatically before `npm run dev` / `npm run build`, and on every save while the dev server runs.
//
// Book file format:
//   ---
//   id: my-book
//   title: My Book
//   author: A. Writer
//   genre: fantasy              (fantasy | sci-fi)
//   hook: One sentence that sells it.
//   tags: [tag one, tag two]
//   pages: 160
//   cover: #4a1712              (cover colour)
//   foil: #d8b35a               (foil colour)
//   material: leather           (leather | cloth)
//   ---
//   ## First chapter title
//   Paragraphs separated by blank lines. *Italics* are allowed. A line with *** is a scene break.
//   ## Second chapter title
//   ...
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'src/content/books')
const OUT_INDEX = path.join(ROOT, 'src/content/catalogue.generated.json')
const OUT_TEXT = path.join(ROOT, 'public/books')
// Real novels to shelve. Each becomes a book once src/content/books/<id>.md (its summary) exists; until
// then it is shelved with its title and author but cannot be opened.
const SHELF_LIST = path.join(ROOT, 'src/content/shelf-list.json')
export const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
const GENRES = new Set(['fantasy', 'sci-fi'])

function parseFrontmatter(src, file) {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!m) throw new Error(`${file}: missing --- frontmatter ---`)
  const meta = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+)\s*:\s*(.*)$/)
    if (!kv) continue
    let v = kv[2].trim()
    if (v.startsWith('[') && v.endsWith(']')) v = v.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean)
    else if (/^\d+$/.test(v)) v = Number(v)
    meta[kv[1]] = v
  }
  return { meta, body: src.slice(m[0].length) }
}

function parseChapters(body) {
  const chapters = []
  let cur = null
  let para = []
  const flush = () => { if (cur && para.length) cur.paragraphs.push(para.join(' ').trim()); para = [] }
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim()
    const h = line.match(/^##\s+(.+)$/)
    if (h) { flush(); cur = { title: h[1].trim(), paragraphs: [] }; chapters.push(cur); continue }
    if (!cur) continue
    if (line === '') { flush(); continue }
    if (line === '***') { flush(); cur.paragraphs.push('***'); continue }
    para.push(line)
  }
  flush()
  return chapters
}

export function buildBooks({ quiet = false } = {}) {
  fs.mkdirSync(OUT_TEXT, { recursive: true })
  const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.md')).sort()
  const index = []
  const seen = new Set()
  for (const f of files) {
    const src = fs.readFileSync(path.join(SRC, f), 'utf8')
    const { meta, body } = parseFrontmatter(src, f)
    for (const k of ['id', 'title', 'author', 'genre', 'hook']) if (!meta[k]) throw new Error(`${f}: missing "${k}"`)
    if (!GENRES.has(meta.genre)) throw new Error(`${f}: unknown genre "${meta.genre}"`)
    if (seen.has(meta.id)) throw new Error(`${f}: duplicate id "${meta.id}"`)
    seen.add(meta.id)
    const chapters = parseChapters(body)
    if (!chapters.length) throw new Error(`${f}: no "## Chapter" headings`)
    const words = chapters.reduce((a, c) => a + c.paragraphs.join(' ').split(/\s+/).filter(Boolean).length, 0)
    index.push({
      id: meta.id, title: meta.title, author: meta.author, genre: meta.genre, hook: meta.hook,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      pages: meta.pages || Math.max(100, Math.min(200, Math.round(words / 60))),
      cover: { color: meta.cover || '#3a2418', foil: meta.foil || '#d0ad5c', material: meta.material === 'cloth' ? 'cloth' : 'leather' },
      chapters: chapters.map((c) => ({ title: c.title })),
      words,
      kind: meta.kind === 'summary' ? 'summary' : 'original', readable: true, pagesFromFile: !!meta.pages, coverFromFile: !!meta.cover,
      ...(meta.year ? { year: meta.year } : {}), ...(meta.series ? { series: meta.series } : {}),
    })
    const text = JSON.stringify({ id: meta.id, chapters })
    index[index.length - 1].v = crypto.createHash('sha1').update(text).digest('hex').slice(0, 10) // cache-buster
    const out = path.join(OUT_TEXT, `${meta.id}.json`)
    if (!fs.existsSync(out) || fs.readFileSync(out, 'utf8') !== text) fs.writeFileSync(out, text)
  }
  // remove text for books that no longer exist
  for (const f of fs.readdirSync(OUT_TEXT)) if (f.endsWith('.json') && !seen.has(f.slice(0, -5))) fs.unlinkSync(path.join(OUT_TEXT, f))

  // Real novels from the shelf list: a written summary picks up the list's facts; the rest are shelved
  // as not-yet-readable entries (title, author, year, series, page count) with a generated binding.
  if (fs.existsSync(SHELF_LIST)) {
    const list = JSON.parse(fs.readFileSync(SHELF_LIST, 'utf8'))
    const COVERS = {
      fantasy: ['#4a1712', '#5a2a14', '#2c3a22', '#3d0f1a', '#3d2a1c', '#2b1d14', '#33301f', '#1f3326', '#4f1f2b', '#2a1d14'],
      'sci-fi': ['#1d2a4a', '#10303a', '#263347', '#1f2a33', '#2a2440', '#162238', '#2e3a3d', '#1e2b45', '#24303a', '#121212'],
    }
    const FOILS = ['#d8b35a', '#cfae62', '#d6b974', '#c9a24e', '#dcb46e', '#c8c8c0']
    const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
    const binding = (genre, h) => ({ color: COVERS[genre][h % 10], foil: FOILS[(h >>> 4) % FOILS.length], material: (h >>> 8) % 3 === 0 ? 'cloth' : 'leather' })
    for (const e of list) {
      for (const k of ['title', 'author', 'genre', 'pages']) if (!e[k]) throw new Error(`shelf-list.json: "${e.title ?? '?'}" is missing "${k}"`)
      if (!GENRES.has(e.genre)) throw new Error(`shelf-list.json: "${e.title}": unknown genre "${e.genre}"`)
      const id = e.id ?? slug(e.title)
      const written = index.find((b) => b.id === id)
      if (written) {
        Object.assign(written, { kind: 'summary', year: written.year ?? e.year, series: written.series ?? e.series })
        if (!written.pagesFromFile) written.pages = e.pages
        // a summary file may leave out its binding: give it the one this title would have been shelved with
        if (!written.coverFromFile) written.cover = binding(e.genre, hash(id))
        continue
      }
      if (seen.has(id)) throw new Error(`shelf-list.json: duplicate id "${id}"`)
      seen.add(id)
      const h = hash(id)
      index.push({
        id, title: e.title, author: e.author, genre: e.genre, hook: '', tags: [],
        pages: e.pages,
        cover: binding(e.genre, h),
        chapters: [], words: 0, kind: 'summary', readable: false,
        ...(e.year ? { year: e.year } : {}), ...(e.series ? { series: e.series } : {}),
        v: '',
      })
    }
  }
  for (const b of index) { delete b.pagesFromFile; delete b.coverFromFile }
  const json = JSON.stringify(index, null, 1)
  if (!fs.existsSync(OUT_INDEX) || fs.readFileSync(OUT_INDEX, 'utf8') !== json) fs.writeFileSync(OUT_INDEX, json)
  if (!quiet) {
    const words = index.reduce((a, b) => a + b.words, 0)
    console.log(`books: ${index.length} (${words.toLocaleString()} words), index ${(json.length / 1024).toFixed(1)} KB`)
  }
  return index
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) buildBooks()
