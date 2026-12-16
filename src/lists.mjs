/**
 * The Checklist and the Repos list of the Project Manager tab: two plain Markdown files in the private vault
 * (todo.md and repos.md), so the owner can edit them on the page AND any AI can read and edit them ("add this to the checklist").
 *
 *   ## Category                         a heading = a category
 *   - [ ] **Title** — small label       a line at the left edge = an item ([x] = done)
 *     any indented lines                 notes of that item (kept as they are)
 *
 * Safety: the page can only choose one of the two fixed files, the list it sends is checked and rebuilt (limits on size and count, no way to
 * make a heading or an item out of a note), a save needs the revision it was based on (so it never overwrites an AI's newer edit), and the
 * only Git action is: commit that one file. Nothing is pushed.
 */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { laneFor, parseTable } from './board.mjs'
import { git } from './projects.mjs'

export const KINDS = {
  todo: { file: 'todo.md', head: '# Todo', cats: ['Try', 'Build next', 'Fix', 'Setup', 'Parked'], what: 'Todo list' },
  repos: { file: 'repos.md', head: '# Repositories', cats: ['Editing', 'Other'], what: 'Repository list' },
}
export const LIMITS = { cats: 12, items: 400, title: 200, meta: 120, note: 400, notes: 40, cat: 60, text: 20, preface: 2000, bytes: 300_000 }

const CTL = /[\u0000-\u001f\u007f]/g
const one = (s, n) => String(s ?? '').replace(CTL, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
const sha = (t) => createHash('sha1').update(t).digest('hex')

function splitTitle(s) {
  const m = /^\*\*(.+?)\*\*(?:\s+[—–-]+\s+(.*))?\s*$/.exec(s)
  if (m) return { title: one(m[1], LIMITS.title), meta: one(m[2], LIMITS.meta) }
  const i = s.indexOf(' — ')
  return i > 0 ? { title: one(s.slice(0, i), LIMITS.title), meta: one(s.slice(i + 3), LIMITS.meta) } : { title: one(s, LIMITS.title), meta: '' }
}

/** Markdown text -> { preface, cats: [{ name, text: [], items: [{ done, title, meta, notes: [] }] }] } */
export function parse(text) {
  const model = { preface: '', cats: [] }
  const pre = []
  let cat = null
  let item = null
  for (const l of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const h = /^##\s+(.+?)\s*#*\s*$/.exec(l)
    if (h) {
      cat = { name: one(h[1], LIMITS.cat), text: [], items: [] }
      model.cats.push(cat)
      item = null
      continue
    }
    if (!cat) {
      pre.push(l)
      continue
    }
    const it = /^- \[([ xX])\] ?(.*)$/.exec(l)
    if (it) {
      item = { done: it[1] !== ' ', ...splitTitle(it[2]), notes: [] }
      cat.items.push(item)
      continue
    }
    if (item && /^(?: {2}|\t)/.test(l)) {
      const n = l.replace(/^(?: {1,2}|\t)/, '').replace(CTL, ' ').trimEnd().slice(0, LIMITS.note)
      if (n.trim()) item.notes.push(n)
      continue
    }
    if (l.trim()) {
      cat.text.push(l.replace(CTL, ' ').trimEnd().slice(0, LIMITS.note))
      item = null
    }
  }
  model.preface = pre.join('\n').trim().slice(0, LIMITS.preface)
  return model
}

export function serialize(model) {
  const out = []
  if (model.preface) out.push(model.preface, '')
  for (const c of model.cats) {
    out.push(`## ${c.name}`, '')
    for (const t of c.text) out.push(t)
    if (c.text.length) out.push('')
    for (const it of c.items) {
      out.push(`- [${it.done ? 'x' : ' '}] **${it.title}**${it.meta ? ` — ${it.meta}` : ''}`)
      for (const n of it.notes) out.push(`  ${n}`)
    }
    out.push('')
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

/** Checks a list that came from the page and rebuilds it from scratch. Throws an Error whose message is a plain sentence. */
export function clean(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.cats)) throw new Error('That list is not valid.')
  if (raw.cats.length > LIMITS.cats) throw new Error(`At most ${LIMITS.cats} categories.`)
  let total = 0
  const seen = new Set()
  const cats = raw.cats.map((c) => {
    const name = one(String(c?.name ?? '').replace(/^#+\s*/, ''), LIMITS.cat)
    if (!name) throw new Error('A category needs a name.')
    if (seen.has(name.toLowerCase())) throw new Error(`Two categories are called "${name}".`)
    seen.add(name.toLowerCase())
    const items = (Array.isArray(c.items) ? c.items : []).map((it) => {
      total++
      const title = one(String(it?.title ?? '').replace(/\*\*/g, ''), LIMITS.title)
      if (!title) throw new Error('An item needs a title.')
      const notes = (Array.isArray(it.notes) ? it.notes : [])
        .slice(0, LIMITS.notes)
        .map((n) => String(n ?? '').replace(CTL, ' ').trimEnd().slice(0, LIMITS.note))
        .filter((n) => n.trim())
      return { done: it.done === true, title, meta: one(it.meta, LIMITS.meta), notes }
    })
    const text = (Array.isArray(c.text) ? c.text : [])
      .slice(0, LIMITS.text)
      .map((t) => String(t ?? '').replace(CTL, ' ').trimEnd().slice(0, LIMITS.note))
      .filter((t) => t.trim() && !/^\s/.test(t) && !/^(##\s|- \[)/.test(t))
    return { name, text, items }
  })
  if (total > LIMITS.items) throw new Error(`At most ${LIMITS.items} items.`)
  const preface = String(raw.preface ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(CTL, ' ').trimEnd())
    .filter((l) => !/^##\s|^- \[/.test(l))
    .join('\n')
    .trim()
    .slice(0, LIMITS.preface)
  return { preface, cats }
}

export const starter = (kind) => ({ preface: KINDS[kind].head, cats: KINDS[kind].cats.map((name) => ({ name, text: [], items: [] })) })

export function readList(vaultDir, kind) {
  const spec = KINDS[kind]
  if (!spec) throw new Error('Unknown list.')
  let text = null
  try {
    text = readFileSync(join(vaultDir, spec.file), 'utf8')
  } catch {
    text = null
  }
  if (text === null) return { exists: false, rev: '', model: starter(kind) }
  if (Buffer.byteLength(text) > LIMITS.bytes) throw new Error(`${spec.file} is too big to open here.`)
  return { exists: true, rev: sha(text), model: parse(text) }
}

/** Commits that one file in the vault (never anything else, never a push). Says what happened in `note`. */
async function commitFile(vaultDir, file, message) {
  if (!existsSync(join(vaultDir, '.git'))) return { committed: false, ahead: null, note: 'The vault is not a Git folder, so nothing was committed.' }
  const add = await git(vaultDir, ['add', '--', file])
  if (!add.ok) return { committed: false, ahead: null, note: 'Saved, but Git could not add the file.' }
  if ((await git(vaultDir, ['diff', '--cached', '--quiet', '--', file])).ok) return { committed: false, ahead: await ahead(vaultDir), note: '' }
  let c = await git(vaultDir, ['commit', '-q', '-m', message, '--', file])
  if (!c.ok && /who you are|user\.(name|email)|identity/i.test(c.err)) {
    c = await git(vaultDir, ['-c', 'user.name=Vibe Hub', '-c', 'user.email=hub@localhost.invalid', 'commit', '-q', '-m', message, '--', file])
  }
  return c.ok ? { committed: true, ahead: await ahead(vaultDir), note: '' } : { committed: false, ahead: null, note: 'Saved, but Git could not commit it.' }
}
async function ahead(dir) {
  const r = await git(dir, ['rev-list', '--count', '@{u}..HEAD'])
  return r.ok && /^\d+$/.test(r.out) ? Number(r.out) : null
}

/** Saves the list the page sends. A save is refused (conflict) when the file changed since the page read it. */
export async function saveList({ vaultDir, kind, rev, model }) {
  const spec = KINDS[kind]
  if (!spec) throw new Error('Unknown list.')
  const cur = readList(vaultDir, kind)
  if (cur.rev !== String(rev ?? '')) return { conflict: true, ...cur }
  const next = clean(model)
  const text = serialize(next)
  if (Buffer.byteLength(text) > LIMITS.bytes) throw new Error('That list is too big.')
  const file = join(vaultDir, spec.file)
  const tmp = `${file}.hub-tmp`
  writeFileSync(tmp, text)
  renameSync(tmp, file)
  const g = await commitFile(vaultDir, spec.file, `${spec.what}: edited from the Hub`)
  return { rev: sha(text), model: next, committed: g.committed, ahead: g.ahead, note: g.note }
}

/** The short sentences and the numbers for the Overview: checklist, repositories and projects by status. */
export function overview(vaultDir) {
  const todo = readList(vaultDir, 'todo').model
  const repos = readList(vaultDir, 'repos').model
  const cats = todo.cats.map((c) => ({ name: c.name, total: c.items.length, done: c.items.filter((i) => i.done).length }))
  const total = cats.reduce((n, c) => n + c.total, 0)
  const done = cats.reduce((n, c) => n + c.done, 0)
  const next = []
  for (const c of todo.cats) for (const i of c.items) if (!i.done && next.length < 5) next.push({ title: i.title, cat: c.name })
  const repoCount = repos.cats.reduce((n, c) => n + c.items.length, 0)

  const lanes = {}
  let projects = 0
  try {
    for (const r of parseTable(readFileSync(join(vaultDir, 'projects.md'), 'utf8')).slice(0, 200)) {
      const lane = laneFor(r.status)
      lanes[lane] = (lanes[lane] ?? 0) + 1
      projects++
    }
  } catch {
    // no projects.md: the graph is just left out
  }
  const open = total - done
  const busiest = cats.map((c) => ({ ...c, open: c.total - c.done })).sort((a, b) => b.open - a.open)[0]
  const sentences = []
  sentences.push(total ? `You have ${open} thing${open === 1 ? '' : 's'} to do and ${done} done.` : 'Your checklist is empty. Add something here, or ask an AI to add it.')
  if (open > 0 && busiest && busiest.open > 0 && cats.length > 1) sentences.push(`Most are in "${busiest.name}" (${busiest.open}).`)
  if (projects) sentences.push(`You have ${projects} project${projects === 1 ? '' : 's'}: ${Object.entries(lanes).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ')}.`)
  if (repoCount) sentences.push(`You saved ${repoCount} repositor${repoCount === 1 ? 'y' : 'ies'} for later.`)
  return { todo: { total, done, open, cats, next }, repos: { total: repoCount }, lanes, projects, sentences }
}
