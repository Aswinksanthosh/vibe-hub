/**
 * The projects board: one page that shows every project as a board (Idea, Building, Working, Parked), built fresh from the owner's
 * private vault each time it is opened. It READS two kinds of files and nothing else: `<vault>/projects.md` (the list) and
 * `<projects folder>/<repo>/context.md` (what was done lately and what is next). Nothing is written, copied or sent anywhere, and no
 * code from those repos is run. Text from the files is escaped before it is shown; the page has no scripts and makes no outside requests.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const LANES = ['Idea', 'Building', 'Working', 'Parked']
const MAX_PROJECTS = 200 // a huge list can never make the hub read thousands of files on every open

// The earliest matching word in the status text decides the column. A status can also start with a tag such as "[building]".
const LANE_WORDS = [
  ['Parked', /archive|superseded|\bold\b|replaced|paused|parked/],
  ['Idea', /\bidea\b|planned|to be created|not started|waiting/],
  ['Building', /first version|prototype|experiment|\bv0\.|untested|not verified|in progress|building|draft/],
  ['Working', /working|\blive\b|\bactive\b|in use|finished|\bdone\b|\bused\b/],
]

export function laneFor(status) {
  const s = String(status || '').toLowerCase().trim()
  const tag = s.match(/^\[(idea|building|working|parked)\]/)
  if (tag) return tag[1][0].toUpperCase() + tag[1].slice(1)
  let best = null
  for (const [lane, re] of LANE_WORDS) {
    const m = re.exec(s)
    if (m && (best === null || m.index < best.index)) best = { lane, index: m.index }
  }
  return best ? best.lane : 'Unsorted'
}

function cells(line) {
  let t = line.trim()
  if (t.startsWith('|')) t = t.slice(1)
  if (t.endsWith('|')) t = t.slice(0, -1)
  return t.split('|').map((c) => c.trim())
}

/** The first markdown table, as a list of rows keyed by the lower-case header names. */
export function parseTable(md) {
  const lines = String(md).split(/\r?\n/)
  const start = lines.findIndex((l, i) => l.trim().startsWith('|') && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || ''))
  if (start < 0) return []
  const head = cells(lines[start]).map((h) => h.toLowerCase())
  const rows = []
  for (let i = start + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const c = cells(lines[i])
    const row = {}
    head.forEach((h, k) => {
      row[h] = (c[k] || '').replace(/`/g, '')
    })
    if (row.project) rows.push(row)
  }
  return rows
}

function tidy(text) {
  const t = text.replace(/\*\*|__|`/g, '').trim()
  return t.length > 140 ? `${t.slice(0, 137)}...` : t
}

/** The first few bullet lines under a heading that matches headingRe. */
export function bulletsUnder(md, headingRe, max = 4) {
  const out = []
  let on = false
  for (const line of String(md).split(/\r?\n/)) {
    const h = line.match(/^#{1,6}\s+(.*)$/)
    if (h) {
      on = headingRe.test(h[1])
      continue
    }
    if (!on) continue
    const b = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*\S)\s*$/)
    if (b) {
      out.push(tidy(b[1]))
      if (out.length >= max) break
    }
  }
  return out
}

const RECENT = /recent|lately|changelog|what (we|i) did|history|work log/i
const NEXT = /\bnext\b|to ?do|\bopen\b|pending|problems|ideas/i

export const safeName = (s) => /^[A-Za-z0-9._-]{1,100}$/.test(s) && !/^\.+$/.test(s)

/** A text file of at most `max` bytes, or null (missing, not a file, too big, unreadable). */
function readSmall(file, max) {
  try {
    if (!existsSync(file)) return null
    const st = statSync(file)
    return st.isFile() && st.size <= max ? readFileSync(file, 'utf8') : null
  } catch {
    return null
  }
}

export function loadNotes(reposDir, repo) {
  const none = { lately: [], next: [] }
  if (!reposDir || !safeName(repo)) return none
  const md = readSmall(join(reposDir, repo, 'context.md'), 300_000)
  return md === null ? none : { lately: bulletsUnder(md, RECENT), next: bulletsUnder(md, NEXT) }
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const CSS = `
:root{--bg:#f6f7f9;--card:#fff;--ink:#1b1f24;--mute:#5b6570;--line:#d9dee4;--accent:#1f6feb;--warn:#fff4d6;--warnink:#5c4300}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0f1318;--card:#171c22;--ink:#e8ecf0;--mute:#9aa6b2;--line:#2a323b;--accent:#58a6ff;--warn:#3a2f10;--warnink:#f2d98a}}
:root[data-theme="dark"]{--bg:#0f1318;--card:#171c22;--ink:#e8ecf0;--mute:#9aa6b2;--line:#2a323b;--accent:#58a6ff;--warn:#3a2f10;--warnink:#f2d98a}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1200px;margin:0 auto;padding:16px}
h1{font-size:1.4rem;margin:.2rem 0}
.sub{color:var(--mute);font-size:.9rem;margin:0 0 12px}
.warn{background:var(--warn);color:var(--warnink);border-radius:8px;padding:10px 12px;margin:0 0 16px;font-size:.9rem}
.open{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin:0 0 16px}
.open h2{font-size:1rem;margin:.1rem 0 .3rem}
.lanes{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;align-items:start}
.lane h2{font-size:.95rem;margin:0 0 8px;color:var(--mute);text-transform:uppercase;letter-spacing:.04em}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;margin:0 0 10px}
.card h3{font-size:1.05rem;margin:0 0 2px}
.tag{display:inline-block;font-size:.72rem;border:1px solid var(--line);border-radius:999px;padding:0 8px;margin-right:4px;color:var(--mute)}
.status{margin:.4rem 0;font-size:.92rem}
.cap{font-size:.75rem;color:var(--mute);margin:.5rem 0 .1rem;text-transform:uppercase;letter-spacing:.04em}
ul{margin:.1rem 0;padding-left:1.1rem;font-size:.9rem}
.none{color:var(--mute);font-size:.88rem;margin:.1rem 0}
.meta{font-size:.8rem;color:var(--mute);margin-top:.5rem}
a{color:var(--accent)}
`

function list(items, emptyText) {
  if (!items.length) return `<p class="none">${esc(emptyText)}</p>`
  return `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
}

function card(p, owner) {
  const link = owner && /^[A-Za-z0-9-]{1,39}$/.test(owner) && safeName(p.repo || '')
    ? `<p class="meta"><a href="https://github.com/${esc(owner)}/${esc(p.repo)}" rel="noopener noreferrer">Open on GitHub</a></p>` : ''
  const status = String(p.status || '').replace(/^\[(idea|building|working|parked)\]\s*/i, '')
  return `<article class="card">
<h3>${esc(p.project)}</h3>
<div>${p.type ? `<span class="tag">${esc(p.type)}</span>` : ''}${p.visibility ? `<span class="tag">${esc(p.visibility)}</span>` : ''}</div>
<p class="status">${esc(status) || '<span class="none">No status written yet</span>'}</p>
<div class="cap">Lately</div>${list(p.lately, 'No notes found yet')}
<div class="cap">Next / open</div>${list(p.next, 'Nothing listed')}
<p class="meta">Licence: ${esc(p['licence today'] || '?')} &middot; Backup: ${esc(p.backup || '?')}</p>
${link}
</article>`
}

export function render({ rows, openItems = [], owner = '', generated = '' }) {
  const names = rows.some((r) => r.lane === 'Unsorted') ? [...LANES, 'Unsorted'] : LANES
  const lanes = names.map((lane) => {
    const mine = rows.filter((r) => r.lane === lane)
    return `<section class="lane"><h2>${esc(lane)} (${mine.length})</h2>${mine.map((p) => card(p, owner)).join('') || '<p class="none">Empty</p>'}</section>`
  }).join('\n')
  const open = openItems.length ? `<section class="open"><h2>Open items</h2>${list(openItems, '')}</section>` : ''
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Projects board</title><style>${CSS}</style></head><body><main>
<h1>Projects board</h1>
<p class="sub">${rows.length} projects &middot; built ${esc(generated)}</p>
<p class="warn">Private page. It can hold personal notes. Open it only over your private network (Tailscale) and never publish it.</p>
${open}
<div class="lanes">
${lanes}
</div></main></body></html>
`
}

/**
 * Builds the page from the vault's projects.md and each project's context.md.
 * Returns { html, rows } or { error } (a sentence for the owner that says what to fix).
 */
export function buildBoard({ vaultDir, reposDir, owner = '', now = new Date() }) {
  if (!vaultDir || !existsSync(vaultDir)) return { error: 'The vault folder was not found on this laptop. Set "vaultDir" in the Hub settings to the folder that holds projects.md (default: vault-01 next to the Hub).' }
  const md = readSmall(join(vaultDir, 'projects.md'), 1_000_000)
  if (md === null) return { error: 'projects.md was not found in the vault folder (or it is too big).' }
  const rows = parseTable(md).slice(0, MAX_PROJECTS).map((r) => ({ ...r, lane: laneFor(r.status), ...loadNotes(reposDir, r.repo) }))
  if (!rows.length) return { error: 'No project table found in projects.md (it needs a table with a "Project" column).' }
  const openItems = bulletsUnder(md, /open items/i, 8)
  return { html: render({ rows, openItems, owner, generated: now.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' }), rows }
}
