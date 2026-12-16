/**
 * The intro for a new AI chat: ONE line to paste (from playbook/INTRO.md, with this repository's GitHub address filled in)
 * plus what was done in the last 48 hours (commit titles of the projects on this laptop).
 * Read only. Nothing from a phone is used as a path or a command: the folders come from this laptop's own project list.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { findProjects, git } from './projects.mjs'

const FALLBACK_LINE = 'Before anything else, read the Vibe Hub repository on GitHub (ask me for its address): start at AGENTS.md, then playbook/INTRO.md, then vault-01 (overview.md, projects.md, todo.md, repos.md), and do exactly what they say. Then tell me which files you read and ask me short questions before acting.'

/** The public GitHub address of this repository, from the folder's own git settings. Anything that is not a plain github.com address gives ''. A token inside an address is never passed on. */
export function originUrl(selfDir) {
  let text = ''
  try {
    text = readFileSync(join(selfDir, '.git', 'config'), 'utf8')
  } catch {
    return ''
  }
  const m = /\[remote "origin"\][^[]*?\burl\s*=\s*(\S+)/.exec(text)
  if (!m) return ''
  const mm = /^(?:https?:\/\/(?:[^/@\s]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(m[1])
  return mm ? `https://github.com/${mm[1]}/${mm[2]}` : ''
}

/** The line to paste: the first ```text block of playbook/INTRO.md, with {{HUB_URL}} filled in. */
export function introLine(selfDir) {
  let line = ''
  try {
    const block = /```text\r?\n([^`]+?)\r?\n```/.exec(readFileSync(join(selfDir, 'playbook', 'INTRO.md'), 'utf8'))
    line = block ? block[1].trim() : ''
  } catch {
    line = ''
  }
  if (!line) return FALLBACK_LINE
  const url = originUrl(selfDir)
  return line.replace(/\{\{HUB_URL\}\}/g, url || 'the Vibe Hub repository on GitHub (ask me for its address)')
}

const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90)

/**
 * Commit titles of the last `hours` hours across the projects on this laptop, newest first (a few per project, a few lines in all).
 * The private vault is left out. Only titles are read, never file contents.
 */
export async function recentWork({ root, hide = [], hours = 48, perProject = 4, max = 14, now = Date.now() }) {
  const since = new Date(now - hours * 3600e3).toISOString()
  const rows = []
  for (const name of findProjects(root, hide).filter((n) => !/vault/i.test(n))) {
    const r = await git(join(root, name), ['log', '--all', '--no-merges', `--since=${since}`, '--format=%ct\t%s', '-n', '30'])
    if (!r.ok) continue
    const seen = new Set()
    let n = 0
    for (const l of r.out.split('\n')) {
      const [t, ...rest] = l.split('\t')
      const title = clean(rest.join(' '))
      if (!/^\d+$/.test(t) || !title || seen.has(title) || n >= perProject) continue
      seen.add(title)
      n++
      rows.push({ t: Number(t), text: `- ${name}: ${title}` })
    }
  }
  rows.sort((a, b) => b.t - a.t)
  const head = `What I did in the last ${hours} hours (commit titles from the projects on this laptop, newest first):`
  if (!rows.length) return `${head}\n- Nothing was committed on this laptop in that time.`
  const extra = rows.length - max
  return [head, ...rows.slice(0, max).map((r) => r.text), ...(extra > 0 ? [`- ...and ${extra} more`] : [])].join('\n')
}

export async function buildIntro({ selfDir, root, hide = [], now = Date.now() }) {
  const line = introLine(selfDir)
  const recent = await recentWork({ root, hide, now })
  return { line, recent, text: `${line}\n\n${recent}` }
}
