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
    git(dir, ['log', '-1', '--format=%s%x1f%cr%x1f%ct']),
    git(dir, ['rev-list', '--left-right', '--count', 'HEAD...@{u}']),
    git(dir, ['status', '--porcelain']),
  ])
  let ahead = null
  let behind = null
  if (counts.ok) [ahead, behind] = counts.out.split(/\s+/).map(Number)
  const [subject = '', when = '', ct = '0'] = last.out.split('\x1f')
  // the whole commit title is kept (the page folds it away, it is never cut); `ct` = when the last commit was made (seconds), for sorting
  return { name, branch: branch.out, subject: subject.slice(0, 500), when, ct: Number(ct) || 0, ahead, behind, dirty: status.out ? status.out.split('\n').length : 0, fetched }
}

const tidy = (text) => text.split('\n').filter(Boolean).slice(-4).join('\n').slice(0, 300)
/** The plain-words reason first, then the last lines of Git's own text. */
const said = (raw) => [explain(raw), explain(raw) ? tidy(raw).slice(-200) : tidy(raw)].filter(Boolean).join('\n')

/** Plain words for the usual reasons a pull is refused (the raw Git text is kept at the end for the details). */
export function explain(raw) {
  const t = String(raw)
  if (/would be overwritten|Please commit your changes or stash|local changes/i.test(t)) return 'This project has changes on the laptop that are not saved in Git, and the new code touches the same files, so the pull was refused to protect your work. Save (commit) or undo those changes on the laptop, then pull again.'
  if (/not possible to fast-forward|diverging|divergent/i.test(t)) return 'This project has commits on the laptop that GitHub does not have, so it cannot just move forward. Push or remove them on the laptop first.'
  if (/no tracking information|no such ref was fetched|no upstream|has no upstream/i.test(t)) return 'This branch is not linked to a branch on GitHub.'
  if (/could not resolve host|unable to access|timed out|network is unreachable|connection (reset|refused)/i.test(t)) return 'Could not reach GitHub. Check the laptop\'s internet and try again.'
  if (/authentication failed|could not read username|permission denied|repository not found/i.test(t)) return 'GitHub did not accept the laptop\'s login for this project (or it is private). Sign in to Git on the laptop once.'
  if (/dubious ownership|safe\.directory/i.test(t)) return 'Git does not trust this folder\'s owner. On the laptop run: git config --global --add safe.directory "*"'
  return ''
}

export async function pull(root, name) {
  const dir = join(root, name)
  const before = await git(dir, ['rev-parse', 'HEAD'])
  const branch = (await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])).out
  if (branch === 'HEAD') return { name, ok: false, changed: false, files: [], message: 'This project is not on a branch (detached). On the laptop run: git checkout <branch>' }
  // A branch that is not linked to GitHub yet: fetch, and if GitHub has a branch of the same name, link it (the usual case after a first clone or a push without -u).
  if (!(await git(dir, ['rev-parse', '--abbrev-ref', '@{u}'])).ok) {
    const f = await git(dir, ['fetch', 'origin'], 60_000)
    if (!f.ok) return { name, ok: false, changed: false, files: [], message: said(f.err) }
    if ((await git(dir, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`])).ok) await git(dir, ['branch', `--set-upstream-to=origin/${branch}`, branch])
    else {
      const remote = (await git(dir, ['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin'])).out.split('\n').filter((x) => x && x !== 'origin/HEAD' && x !== 'origin')
      return { name, ok: false, changed: false, files: [], message: `The branch "${branch}" does not exist on GitHub.${remote.length ? ` GitHub has: ${remote.map((x) => x.replace(/^origin\//, '')).join(', ')}. On the laptop run: git checkout ${remote[0].replace(/^origin\//, '')}` : ''}` }
    }
  }
  const r = await git(dir, ['pull', '--ff-only'], 90_000)
  const after = await git(dir, ['rev-parse', 'HEAD'])
  const changed = r.ok && before.out !== after.out
  // Which files the pull changed (used to tell when the admin helper has new code).
  const files = changed ? (await git(dir, ['diff', '--name-only', before.out, after.out])).out.split('\n').filter(Boolean).slice(0, 300) : []
  const raw = r.err || r.out
  return { name, ok: r.ok, changed, files, message: r.ok ? tidy(r.out) : said(raw) }
}

/** The folder whose Git projects are listed: the one in the settings, or - when that holds none - the folder this hub lives in
 *  (its sibling projects are normally cloned next to it). Returns { root, changed }. */
export function chooseRoot(root, hide, here) {
  if (findProjects(root, hide).length || !findProjects(here, hide).length) return { root, changed: false }
  return { root: here, changed: true }
}
