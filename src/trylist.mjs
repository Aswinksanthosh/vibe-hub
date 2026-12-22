/**
 * Reference > Try: a fixed list of repos worth trying (src/trylist-data.json), each read by hand, with plain-words notes.
 * The list lives in the hub's own code, never comes from a phone, and the hub never runs anything from it: the page only COPIES
 * a command. The phone's one write is a mark per repo (To try / Tried / Skip), kept on this laptop in the hub's own folder.
 * A phone can name a repo only by an id from the list and a mark only from the fixed list, so nothing else can be stored.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson, writeAtomic } from './fsutil.mjs'

export const MARKS = ['try', 'tried', 'skip']

const DATA = join(dirname(fileURLToPath(import.meta.url)), 'trylist-data.json')

/** The catalogue as stored in the repo. */
export function loadCatalogue(file = DATA) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

export function createTrylist({ file, catalogue = loadCatalogue() }) {
  const ids = new Set(catalogue.items.map((i) => i.id))
  /** Only known ids with a known mark survive: a damaged or edited file can never smuggle anything else onto the page. */
  const load = () => {
    const d = readJson(file, {})
    const out = {}
    if (d && typeof d === 'object' && !Array.isArray(d)) {
      for (const [id, m] of Object.entries(d)) if (ids.has(id) && MARKS.includes(m)) out[id] = m
    }
    return out
  }
  return {
    /** Everything the page needs in one answer. */
    state: () => ({ checked: catalogue.checked, note: catalogue.note, cats: catalogue.cats, flags: catalogue.flags, risks: catalogue.risks, items: catalogue.items, marks: load() }),
    /** mark = 'try' | 'tried' | 'skip', or '' to clear. */
    mark(id, mark) {
      if (typeof id !== 'string' || !ids.has(id)) return { error: 'Unknown repo.' }
      if (mark !== '' && !MARKS.includes(mark)) return { error: 'Unknown mark.' }
      const marks = load()
      if (mark) marks[id] = mark
      else delete marks[id]
      writeAtomic(file, `${JSON.stringify(marks, null, 2)}\n`)
      return { ok: true, marks }
    },
  }
}

const RISK_DOT = { low: '\u{1F7E2}', medium: '\u{1F7E1}', high: '\u{1F534}' }
const RISK_WORD = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' }

/** The same list as a Markdown page for GitHub (docs/REPOS-TO-TRY.md). A test keeps the file equal to this, so the two can never drift apart. */
export function reposMarkdown(cat = loadCatalogue()) {
  const out = []
  out.push('# Repos to try', '')
  out.push('<!-- Generated from src/trylist-data.json by `node bin/repos-md.mjs`. Edit the JSON, not this file. -->', '')
  out.push(`**${cat.items.length} repos, website design first.** Each was downloaded and read by hand on ${cat.checked} (README, licence, scripts, hooks). **Nothing was run or installed.** ${cat.note}`, '')
  out.push("The same list, with search, filters and your own To try / Tried / Skip marks, is the Vibe Hub page **Reference > Try**.", '')
  out.push('Every install command runs someone else\'s code with your permissions: install one at a time and read it first. Most savings and star numbers in the videos these came from are the makers\' own claims.', '')
  out.push('## Start here (website design)', '')
  out.push('Pick **one** anti-slop design skill (Impeccable or Hallmark), add Anthropic\'s frontend-design, then **Awesome DESIGN.md** for ready design styles and **React Bits** for ready animated parts. Skip the big packs until you need them.', '')
  out.push('Where these came from: two YouTube videos that carried sponsors and affiliate links, so treat the picks as leads, not proof. I checked the repos themselves.', '')
  out.push('## How to read the tags', '')
  for (const [r, text] of Object.entries(cat.risks)) out.push(`- ${RISK_DOT[r]} **${RISK_WORD[r]}**: ${text}`)
  for (const f of Object.values(cat.flags)) out.push(`- **${f.label}**: ${f.meaning}`)
  out.push('')
  for (const c of cat.cats) {
    const items = cat.items.filter((i) => i.cat === c.id)
    if (!items.length) continue
    out.push(`## ${c.name}`, '')
    for (const it of items) {
      out.push(`### [${it.name}](${it.url})`, '')
      const tags = [`${RISK_DOT[it.risk]} ${RISK_WORD[it.risk]}`, it.tokens > 0 ? `about ${it.tokens.toLocaleString('en')} tokens in every chat` : '0 tokens in every chat', it.license, `updated ${it.updated}`]
      out.push(tags.join(' \u00B7 '))
      if (it.flags.length) out.push('', `Tags: ${it.flags.map((f) => cat.flags[f].label).join(', ')}`)
      out.push('', it.what, '', `**Watch:** ${it.watch}`, '')
      out.push(it.install ? `Install (copy): \`${it.install}\`` : 'No install command: open the link and follow its README.', '')
    }
  }
  out.push('## Adding a repo', '', 'Add an entry to `src/trylist-data.json` (the tests check its link, tags and dates), then run `node bin/repos-md.mjs` to rewrite this page.', '')
  return out.join('\n')
}
