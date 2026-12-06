// Imports book summaries written elsewhere (e.g. Gemini, using docs/gemini/prompt.md).
// Save each reply as a .txt or .md file in docs/gemini/replies/, then run:
//   node scripts/import-summaries.mjs            (adds new books, skips ones already written)
//   node scripts/import-summaries.mjs --force    (also replaces existing summaries)
// Each book is checked (known title, header fields, sections, length, no lists, long quotations)
// and written to src/content/books/<id>.md. The site picks them up on the next build / dev reload.
import fs from 'node:fs'
import path from 'node:path'
import { slug } from './build-books.mjs'

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const REPLIES = arg('from', 'docs/gemini/replies')
const OUT = 'src/content/books'
const force = process.argv.includes('--force')
const list = JSON.parse(fs.readFileSync('src/content/shelf-list.json', 'utf8'))
const known = new Map(list.map((e) => [e.id ?? slug(e.title), e]))

if (!fs.existsSync(REPLIES)) { fs.mkdirSync(REPLIES, { recursive: true }); console.log(`created ${REPLIES}/ (put Gemini replies there)`); process.exit(0) }
// natural order, so "batch 2" comes before "batch_10"; a book found again in a later file replaces the earlier copy
const num = (f) => Number((f.match(/(\d+)(?!.*\d)/) ?? [0, 0])[1])
const files = fs.readdirSync(REPLIES).filter((f) => /\.(txt|md)$/i.test(f)).sort((a, b) => num(a) - num(b) || a.localeCompare(b))
let added = 0, replaced = 0, skipped = 0
const problems = []
const books = new Map() // id -> { out, dest, line } (last copy wins)

/**
 * Downloads from Gemini Canvas mangle the format: the <<<BOOK id>>> markers become "<<>>" and
 * "<<&lt;END&gt;>>", and the header block collapses onto one line ("id: x title: … confidence: high").
 * Rewrite that into the documented format before parsing.
 */
const KEYS = ['id', 'title', 'author', 'genre', 'kind', 'hook', 'tags', 'confidence']
function normalise(src) {
  return src
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/^<<+\s*END\s*>+>\s*$/gm, '<<<END>>>')
    .replace(/^<<>>\s*$/gm, '')
    .replace(/^id:\s*([a-z0-9-]+)\s+title:.*$/gm, (line, id) => {
      const parts = line.split(new RegExp(`\\s*\\b(${KEYS.join('|')}):\\s*`)).slice(1)
      const fields = []
      for (let i = 0; i < parts.length; i += 2) fields.push(`${parts[i]}: ${(parts[i + 1] ?? '').trim()}`)
      return `<<<BOOK ${id}>>>\n---\n${fields.join('\n')}\n---\n`
    })
}

for (const f of files) {
  const src = normalise(fs.readFileSync(path.join(REPLIES, f), 'utf8').replace(/\r\n/g, '\n'))
  const re = /<<<BOOK\s+([a-z0-9-]+)\s*>>>([\s\S]*?)<<<END>>>/g
  let m, n = 0
  while ((m = re.exec(src))) {
    n++
    const id = m[1]
    let body = m[2].trim()
    // tolerate a code fence around the book
    body = body.replace(/^```[a-z]*\n/, '').replace(/\n```$/, '').trim()
    const where = `${f}: ${id}`
    const e = known.get(id)
    if (!e) { problems.push(`${where}: not in shelf-list.json (check the id)`); continue }
    const fm = body.match(/^---\n([\s\S]*?)\n---\n/)
    if (!fm) { problems.push(`${where}: missing the --- header block`); continue }
    const meta = Object.fromEntries(fm[1].split('\n').map((l) => l.match(/^(\w+)\s*:\s*(.*)$/)).filter(Boolean).map((x) => [x[1], x[2].trim()]))
    let text = body.slice(fm[0].length)
    // clean up common markdown slips: bold -> plain, list markers -> paragraphs
    text = text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/^\s*[-*•]\s+/gm, '').replace(/^###+\s+/gm, '## ')
    const sections = text.split('\n').filter((l) => /^##\s+\S/.test(l))
    const words = text.replace(/^##.*$/gm, '').split(/\s+/).filter(Boolean).length
    const issues = []
    if (meta.id && meta.id !== id) issues.push(`header id "${meta.id}" differs from marker`)
    if (!meta.hook) issues.push('no hook')
    if (sections.length < 5) issues.push(`only ${sections.length} sections`)
    if (!sections.some((s) => /main characters/i.test(s))) issues.push('no "Main characters" section')
    if (words < 1500) issues.push(`only ${words} words`)
    // long quotations are a copyright risk: flag any quoted run of 12+ words
    // (pair quote marks within each paragraph: “curly” pairs, and straight quotes in order, so the gap
    // between two separately quoted words is never mistaken for a quotation)
    const quotes = []
    for (const para of text.split(/\n\s*\n/)) {
      for (const q of para.matchAll(/“([^“”]*)”/g)) quotes.push(q[1])
      const straight = para.split('"')
      for (let i = 1; i < straight.length - 1; i += 2) quotes.push(straight[i])
    }
    const long = quotes.filter((q) => q.trim().split(/\s+/).length >= 12)
    if (long.length) issues.push(`${long.length} long quotation(s), e.g. "${long[0].slice(0, 60)}…"`)
    const note = issues.length ? `${where}: ${issues.join('; ')}` : null
    if (words < 800 || sections.length < 3) { books.delete(id); if (note) problems.push(note + ' (not imported)'); continue } // too broken to publish
    const conf = /^(high|medium|low)$/.test(meta.confidence ?? '') ? meta.confidence : 'medium'
    const tags = (meta.tags ?? '').replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6)
    const out = [
      '---',
      `id: ${id}`,
      `title: ${e.title}`,
      `author: ${e.author}`,
      `genre: ${e.genre}`,
      'kind: summary',
      `hook: ${(meta.hook ?? '').replace(/\n/g, ' ')}`,
      `tags: [${tags.join(', ')}]`,
      `confidence: ${conf}`,
      '---',
      '',
      text.trim(),
      '',
    ].join('\n')
    books.set(id, { out, note, line: `${id.padEnd(44)} ${String(words).padStart(5)} words  ${String(sections.length).padStart(2)} sections  confidence ${conf}  (${f})` })
  }
  if (!n) problems.push(`${f}: no <<<BOOK id>>> … <<<END>>> blocks found`)
}
for (const [id, b] of books) {
  const dest = path.join(OUT, `${id}.md`)
  if (b.note) problems.push(b.note)
  if (fs.existsSync(dest) && !force) { skipped++; continue }
  if (fs.existsSync(dest)) replaced++; else added++
  fs.writeFileSync(dest, b.out)
  console.log(`ok  ${b.line}`)
}
console.log(`\nadded ${added}, replaced ${replaced}, skipped ${skipped} (already written; use --force to replace)`)
const done = new Set(fs.readdirSync(OUT).map((x) => x.replace(/\.md$/, '')))
console.log(`summaries written: ${[...known.keys()].filter((k) => done.has(k)).length} of ${known.size}`)
if (problems.length) console.log('\nCheck these:\n  ' + problems.join('\n  '))
