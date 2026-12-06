// Optional: draft new books with Claude, offline, into src/content/books/*.md.
// The site never calls the API; it only reads the Markdown files this writes. Review every draft before publishing.
//
// Setup (once):   ant auth login        # or set ANTHROPIC_API_KEY
// One book:       node scripts/draft-book.mjs --wing fantasy --title "The Tidecaller's Debt" --hook "One sentence that sells it."
// Many books:     node scripts/draft-book.mjs --batch ideas.json      (array of { wing, title, hook, author? })
// Options:        --author "Name"  --chapters 7  --words 3000  --force (overwrite an existing file)
//
// Wings: fantasy | sci-fi
import Anthropic from '@anthropic-ai/sdk'
import fs from 'node:fs'
import path from 'node:path'

const MODEL = 'claude-opus-5-5'
const OUT = path.resolve('src/content/books')
const WINGS = {
  'fantasy': { name: 'Fantasy', brief: 'epic quests, dragons and war colleges, grimdark crowns, court intrigue, cursed seas and old magic', covers: ['#4a1712', '#5a2a14', '#2c3a22', '#3d0f1a', '#3d2a1c'] },
  'sci-fi': { name: 'Science Fiction', brief: 'starships, far futures, first contact, strange worlds, the cost of new technology', covers: ['#1d2a4a', '#10303a', '#263347', '#1f2a33', '#2a2440'] },
}
const FOILS = ['#d8b35a', '#cfae62', '#d6b974', '#c9a24e', '#dcb46e']

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const has = (k) => process.argv.includes(`--${k}`)
const slug = (s) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
const pick = (a, s) => a[Math.abs([...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % a.length]

const SYSTEM = `You write original adult fantasy and science fiction novellas for "The Midnight Rotunda", an online library.
Each book is presented as a condensed, chapter-by-chapter retelling of a full 100-200 page novel: complete, with every key event, character and turn of the plot kept, told in vivid literary prose with scenes and dialogue rather than as a synopsis.

Rules:
- Everything must be original: invent every name, place, world and plot. Never reuse or imitate the titles, characters, settings or plots of existing books, films or games.
- Adult readers: mature themes, violence and moral complexity are welcome; no explicit sexual content.
- A satisfying, complete arc with a real ending. No cliffhanger, no sequel hook.
- No real-world religions, holidays, countries or technology (no rubber, radio, guns beyond simple crossbows and pistols, etc.).
- British spelling.

Output format, exactly and nothing else (no title line, no preface, no notes):
## First chapter title

Paragraph one.

Paragraph two. Use *asterisks* for italics. A line containing only *** marks a scene break.

## Second chapter title

...`

async function draft(client, { wing, title, hook, author, chapters = Number(arg('chapters', 7)), words = Number(arg('words', 3000)) }) {
  const w = WINGS[wing]
  if (!w) throw new Error(`unknown wing "${wing}" (use ${Object.keys(WINGS).join(', ')})`)
  const id = slug(title)
  const file = path.join(OUT, `${id}.md`)
  if (fs.existsSync(file) && !has('force')) { console.log(`skip ${id} (exists; --force to overwrite)`); return }

  const prompt = `Write the book "${title}" for the ${w.name} wing (${w.brief}).
Hook (the reader sees this on the index card; the story must deliver it): ${hook}
Length: about ${words} words across ${chapters} chapters, each with an evocative title.`

  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 64000,
    output_config: { effort: 'high' },
    // if a safety classifier declines, the API retries on another model inside the same call
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  })
  process.stdout.write(`drafting ${id} `)
  stream.on('text', () => process.stdout.write('.'))
  const msg = await stream.finalMessage()
  process.stdout.write('\n')

  if (msg.stop_reason === 'refusal') throw new Error(`${id}: declined (${msg.stop_details?.category ?? 'no category'})`)
  if (msg.stop_reason === 'max_tokens') throw new Error(`${id}: ran out of tokens; try fewer --words`)
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim()
  const body = text.slice(Math.max(0, text.indexOf('## ')))
  const n = (body.match(/^## /gm) ?? []).length
  if (n < 3) throw new Error(`${id}: expected chapters with "## " headings, got ${n}`)

  const fm = [
    '---', `id: ${id}`, `title: ${title}`, `author: ${author ?? 'Anonymous'}`, `genre: ${wing}`, `hook: ${hook}`,
    'tags: []', `cover: ${pick(w.covers, title)}`, `foil: ${pick(FOILS, title + 'f')}`, `material: ${pick(['leather', 'cloth'], title)}`,
    '---', '', '',
  ].join('\n')
  fs.writeFileSync(file, fm + body + '\n')
  const wordCount = body.split(/\s+/).length
  console.log(`  wrote ${path.relative(process.cwd(), file)}: ${n} chapters, ~${wordCount} words, ${msg.usage.output_tokens} output tokens`)
}

const client = new Anthropic() // ANTHROPIC_API_KEY, or the profile from `ant auth login`
const jobs = has('batch')
  ? JSON.parse(fs.readFileSync(arg('batch'), 'utf8'))
  : [{ wing: arg('wing'), title: arg('title'), hook: arg('hook'), author: arg('author') }]
for (const j of jobs) {
  if (!j.wing || !j.title || !j.hook) { console.error('each book needs --wing, --title and --hook'); process.exit(1) }
  try {
    await draft(client, j)
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) { console.error('Not signed in: run `ant auth login` or set ANTHROPIC_API_KEY.'); process.exit(1) }
    if (e instanceof Anthropic.RateLimitError) { console.error('Rate limited; wait and re-run (finished books are skipped).'); process.exit(1) }
    console.error(String(e?.message ?? e))
  }
}
console.log('Done. Review the drafts, then run the dev server (or `node scripts/build-books.mjs`) to shelve them.')
