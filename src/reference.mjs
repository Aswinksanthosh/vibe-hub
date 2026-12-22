// The Reference tab: your links, your five next tasks and your repos to try, read from three plain Markdown files in the private vault
// (links.md, todo.md, repos.md). The page only reads them, with one exception: the delete button on a task removes that one line (and the
// indented notes under it) from todo.md and commits it in the vault on this laptop (never pushed, so it can be undone with git).
import { execFile } from 'node:child_process'
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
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

const taskText = (raw) => plain(raw).replace(/\s*(\(added [^)]*\)|[\u2014-]\s*added \d{4}-\d{2}-\d{2})\s*$/, '')
const shorten = (t) => (t.length > 140 ? `${t.slice(0, 137)}...` : t)

/** Tasks: the first unchecked lines of todo.md, at most five (the count of the rest is returned too). */
export function parseTasks(md) {
  const all = []
  for (const line of md.split(/\r?\n/)) {
    const m = /^\s*-\s*\[ \]\s+(.+)$/.exec(line)
    if (m) all.push(taskText(m[1]))
  }
  return { tasks: all.slice(0, MAX_TASKS).map(shorten), more: Math.max(0, all.length - MAX_TASKS) }
}

/**
 * Remove ONE unchecked task from todo.md: the first line whose shown text is `text`, plus the indented lines right under it (its notes).
 * `commit(vaultDir, message)` saves it in the vault's git (default: a local commit, never pushed; a failed commit is reported, the change stays).
 */
export async function deleteTask(vaultDir, text, commit = gitCommit) {
  if (!vaultDir || !existsSync(join(vaultDir, 'todo.md'))) return { error: 'todo.md was not found in the vault.' }
  const want = String(text ?? '').trim()
  if (!want || want.length > 400) return { error: 'No task to delete.' }
  const file = join(vaultDir, 'todo.md')
  if (statSync(file).size > MAX_FILE) return { error: 'todo.md is too big to edit here.' }
  const raw = readFileSync(file, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const lines = raw.split(/\r?\n/)
  const at = lines.findIndex((l) => {
    const m = /^\s*-\s*\[ \]\s+(.+)$/.exec(l)
    return m && (shorten(taskText(m[1])) === want || taskText(m[1]) === want)
  })
  if (at < 0) return { error: 'That task is not in todo.md any more. Reload the page.' }
  let end = at + 1
  while (end < lines.length && /^\s{2,}\S/.test(lines[end]) && !/^\s*-\s*\[[ xX]\]/.test(lines[end])) end++
  lines.splice(at, end - at)
  const tmp = `${file}.tmp`
  writeFileSync(tmp, lines.join(eol))
  renameSync(tmp, file)
  let saved = true
  try {
    await commit(vaultDir, `todo: remove "${want.slice(0, 60).replace(/["\r\n]/g, ' ')}"`)
  } catch {
    saved = false
  }
  return { ...readReference(vaultDir), saved }
}

/** A local commit of todo.md only (the owner's own git name and email; nothing is pushed). */
function gitCommit(dir, message) {
  const run = (args) => new Promise((resolve, reject) => execFile('git', ['-C', dir, ...args], { timeout: 15_000, windowsHide: true }, (err) => (err ? reject(err) : resolve())))
  return run(['add', '--', 'todo.md']).then(() => run(['commit', '-q', '-m', message, '--', 'todo.md']))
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
