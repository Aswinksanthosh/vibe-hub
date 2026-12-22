// The Reference tab: your links, your five next tasks and your repos to try, read from three plain Markdown files in the private vault
// (links.md, todo.md, repos.md). Read only: the page never changes them; you or any AI edit the files.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MAX_FILE = 1_000_000
const MAX_TASKS = 5

function readSmall(file) {
  try {
    if (!existsSync(file) || statSync(file).size > MAX_FILE) return ''
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]*)`/g, '$1').trim()

/** Only http(s) links are ever shown as links. */
const safeUrl = (u) => (/^https?:\/\/[^\s<>"']+$/i.test(u) ? u : '')

/** Tasks: the first unchecked lines of todo.md, at most five (the count of the rest is returned too). */
export function parseTasks(md) {
  const all = []
  for (const line of md.split(/\r?\n/)) {
    const m = /^\s*-\s*\[ \]\s+(.+)$/.exec(line)
    if (m) all.push(plain(m[1]).replace(/\s*(\(added [^)]*\)|[\u2014-]\s*added \d{4}-\d{2}-\d{2})\s*$/, ''))
  }
  return { tasks: all.slice(0, MAX_TASKS).map((t) => (t.length > 140 ? `${t.slice(0, 137)}...` : t)), more: Math.max(0, all.length - MAX_TASKS) }
}

/** Repos: "## Category" headings, "- [ ] **owner/name** - note" items; the indented notes under an item are left out (names only). */
export function parseRepos(md) {
  const cats = []
  let cur = null
  for (const line of md.split(/\r?\n/)) {
    const h = /^##\s+(.+)$/.exec(line)
    if (h) {
      cur = { name: plain(h[1]), items: [] }
      cats.push(cur)
      continue
    }
    const m = /^-\s*\[[ xX]\]\s+(.+)$/.exec(line)
    if (m && cur) {
      const [name, ...rest] = plain(m[1]).split(/\s+[\u2014-]\s+/)
      cur.items.push({ name: name.slice(0, 100), note: rest.join(' - ').slice(0, 120) })
    }
  }
  return cats.filter((c) => c.items.length)
}

/** Links: "## Category" headings, "- [Title](https://...) - note" items. */
export function parseLinks(md) {
  const cats = []
  let cur = null
  for (const line of md.split(/\r?\n/)) {
    const h = /^##\s+(.+)$/.exec(line)
    if (h) {
      cur = { name: plain(h[1]), items: [] }
      cats.push(cur)
      continue
    }
    const m = /^-\s*\[([^\]]+)\]\((\S+?)\)(?:\s+[\u2014-]\s+(.*))?$/.exec(line)
    if (m && cur) {
      const url = safeUrl(m[2])
      if (url) cur.items.push({ title: plain(m[1]).slice(0, 80), url, note: plain(m[3] || '').slice(0, 120) })
    }
  }
  return cats.filter((c) => c.items.length)
}

export function readReference(vaultDir) {
  if (!vaultDir || !existsSync(vaultDir)) return { error: 'The vault folder was not found on this laptop. Set "vaultDir" in the Hub settings.' }
  const t = parseTasks(readSmall(join(vaultDir, 'todo.md')))
  return { tasks: t.tasks, moreTasks: t.more, repos: parseRepos(readSmall(join(vaultDir, 'repos.md'))), links: parseLinks(readSmall(join(vaultDir, 'links.md'))) }
}
