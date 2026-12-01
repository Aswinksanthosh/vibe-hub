/**
 * The projects (Git folders) and the two things a phone may do with them: look, and `git pull`.
 * Safety: names from a phone are only ever matched against the folders found here, never used as a path,
 * and a pull is `--ff-only`, so it can fast-forward but never overwrite or merge your own work.
 */

import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Never wait for a password prompt (this runs hidden, nobody could answer it).
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }

export function git(dir, args, timeout = 20_000) {
  return new Promise((resolve) => {
    execFile('git', ['-C', dir, ...args], { timeout, env: GIT_ENV, windowsHide: true, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: String(stdout).trim(), err: String(stderr).trim() || (err ? String(err.message) : '') })
    })
  })
}

export function findProjects(root, hide = []) {
  let names
  try {
    names = readdirSync(root)
  } catch {
    return []
  }
  const hidden = new Set(hide.map((h) => h.toLowerCase()))
  return names
    .filter((n) => !hidden.has(n.toLowerCase()) && existsSync(join(root, n, '.git')))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

/** What the card shows. `behind` = commits waiting on GitHub (only known after a fetch). */
export async function describe(root, name, doFetch) {
  const dir = join(root, name)
  const fetched = doFetch ? (await git(dir, ['fetch', '--quiet'])).ok : null
  const [branch, last, counts, status] = await Promise.all([
    git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']),
    git(dir, ['log', '-1', '--format=%s%x1f%cr']),
    git(dir, ['rev-list', '--left-right', '--count', 'HEAD...@{u}']),
    git(dir, ['status', '--porcelain']),
  ])
  let ahead = null
  let behind = null
  if (counts.ok) [ahead, behind] = counts.out.split(/\s+/).map(Number)
  const [subject = '', when = ''] = last.out.split('\x1f')
  return { name, branch: branch.out, subject: subject.slice(0, 120), when, ahead, behind, dirty: status.out ? status.out.split('\n').length : 0, fetched }
}

const tidy = (text) => text.split('\n').filter(Boolean).slice(-4).join('\n').slice(0, 300)

export async function pull(root, name) {
  const dir = join(root, name)
  const before = await git(dir, ['rev-parse', 'HEAD'])
  const r = await git(dir, ['pull', '--ff-only'], 90_000)
  const after = await git(dir, ['rev-parse', 'HEAD'])
  const changed = r.ok && before.out !== after.out
  // Which files the pull changed (used to tell when the admin helper has new code).
  const files = changed ? (await git(dir, ['diff', '--name-only', before.out, after.out])).out.split('\n').filter(Boolean).slice(0, 300) : []
  return { name, ok: r.ok, changed, files, message: tidy(r.ok ? r.out : r.err || r.out) }
}

/** The folder whose Git projects are listed: the one in the settings, or - when that holds none - the folder this hub lives in
 *  (its sibling projects are normally cloned next to it). Returns { root, changed }. */
export function chooseRoot(root, hide, here) {
  if (findProjects(root, hide).length || !findProjects(here, hide).length) return { root, changed: false }
  return { root: here, changed: true }
}
