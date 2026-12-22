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
