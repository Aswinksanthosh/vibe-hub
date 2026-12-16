/**
 * The projects board: one page that shows every project as a board (Idea, Building, Working, Parked), built fresh from the owner's
 * private vault each time it is opened. Each card has a small bar chart of the project's changes per week (read from its Git history with
 * `git log`, nothing is written); old projects (parked, or no change for 60 days) are folded into a closed "Show old projects" list.
 * It READS two kinds of files and nothing else (plus `git log` for the bars): `<vault>/projects.md` (the list) and
 * `<projects folder>/<repo>/context.md` (what was done lately and what is next). Nothing is written, copied or sent anywhere, and no
 * code from those repos is run. Text from the files is escaped before it is shown; the page has no scripts and makes no outside requests.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const LANES = ['Idea', 'Building', 'Working', 'Parked']
const MAX_PROJECTS = 200 // a huge list can never make the hub read thousands of files on every open
const WEEKS = 8 // the activity bars show the last 8 weeks
const OLD_DAYS = 60 // a project with no change for this long counts as old and is folded away
const DAY = 86400
const GIT_BUDGET_MS = 8000 // after this the rest of the projects are shown without bars (the next open fills them in from the cache)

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
:root{--bg:#f6f7f9;--card:#fff;--ink:#1b1f24;--mute:#5b6570;--line:#d9dee4;--accent:#1f6feb;--warn:#fff4d6;--warnink:#5c4300;--working:#1a7f37;--building:#b26a00;--idea:#1f6feb}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0f1318;--card:#171c22;--ink:#e8ecf0;--mute:#9aa6b2;--line:#2a323b;--accent:#58a6ff;--warn:#3a2f10;--warnink:#f2d98a;--working:#3fb950;--building:#e3b341;--idea:#58a6ff}}
:root[data-theme="dark"]{--bg:#0f1318;--card:#171c22;--ink:#e8ecf0;--mute:#9aa6b2;--line:#2a323b;--accent:#58a6ff;--warn:#3a2f10;--warnink:#f2d98a;--working:#3fb950;--building:#e3b341;--idea:#58a6ff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1100px;margin:0 auto;padding:16px}
h1{font-size:1.5rem;margin:.2rem 0}
.sub{color:var(--mute);font-size:.95rem;margin:0 0 10px}
.nav{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
.nav a{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:6px 14px;text-decoration:none;font-weight:600}
.warn{background:var(--warn);color:var(--warnink);border-radius:8px;padding:10px 12px;margin:0 0 16px;font-size:.9rem}
.open{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin:0 0 16px}
.open h2{font-size:1.05rem;margin:.1rem 0 .3rem}
.lanes{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;align-items:start}
.lane{scroll-margin-top:12px}
.lane h2{font-size:1.1rem;margin:0 0 10px;padding-left:10px;border-left:6px solid var(--mute)}
#lane-working h2{border-color:var(--working)}
#lane-building h2{border-color:var(--building)}
#lane-idea h2{border-color:var(--idea)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 12px}
.card h3{font-size:1.15rem;margin:0 0 4px}
.tag{display:inline-block;font-size:.75rem;border:1px solid var(--line);border-radius:999px;padding:0 8px;margin-right:4px;color:var(--mute)}
.status{margin:.5rem 0;font-size:1rem}
.chart{display:flex;align-items:flex-end;gap:12px;margin:.6rem 0;padding:8px 10px;border:1px solid var(--line);border-radius:10px}
.chart svg{width:110px;height:46px;flex:none}
.chart .on{fill:var(--accent)}
.chart .off{fill:var(--line)}
.cn{font-size:.9rem;line-height:1.3}
.cn span{color:var(--mute)}
.cap{font-size:.78rem;color:var(--mute);margin:.7rem 0 .1rem;text-transform:uppercase;letter-spacing:.04em;font-weight:700}
ul{margin:.1rem 0;padding-left:1.2rem;font-size:.95rem}
li{margin:0 0 3px}
.none{color:var(--mute);font-size:.9rem;margin:.1rem 0}
.meta{font-size:.82rem;color:var(--mute);margin-top:.6rem}
.oldbox{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;margin:22px 0 0}
.oldbox summary{cursor:pointer;font-weight:600}
a{color:var(--accent)}
`

/** The words of a status without a leading hand-written tag such as "[building]". */
const plainStatus = (s) => String(s || '').replace(/^\[(idea|building|working|parked)\]\s*/i, '')

/** Changes per week, oldest first: index WEEKS-1 is the current week. */
export function weekBuckets(stamps, nowSec) {
  const weeks = Array(WEEKS).fill(0)
  for (const t of stamps) {
    const age = Math.floor((nowSec - t) / (7 * DAY))
    if (age < 0) weeks[WEEKS - 1]++
    else if (age < WEEKS) weeks[WEEKS - 1 - age]++
  }
  return weeks
}

/** The project's changes per week and the time of its last change, read with `git log` (fixed arguments, nothing written). null = no Git history here. */
export function gitActivity(dir, now = Date.now()) {
  if (!existsSync(join(dir, '.git'))) return null
  const log = (args) =>
    execFileSync('git', ['-C', dir, '--no-pager', 'log', '--all', ...args], {
      encoding: 'utf8', timeout: 4000, maxBuffer: 4_000_000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    })
  try {
    const nowSec = Math.floor(now / 1000)
    const stamps = log([`--since=${nowSec - WEEKS * 7 * DAY}`, '--format=%ct']).split('\n').map(Number).filter((n) => n > 0)
    const last = Number(log(['-1', '--format=%ct']).trim())
    return { weeks: weekBuckets(stamps, nowSec), last: last > 0 ? last : 0 }
  } catch {
    return null
  }
}

const actCache = new Map()
/** gitActivity with a one-minute memory, so opening the board twice does not run Git for every project twice. */
export function cachedActivity(dir, now = Date.now()) {
  const hit = actCache.get(dir)
  if (hit && now - hit.at < 60_000) return hit.data
  const data = gitActivity(dir, now)
  if (actCache.size > 400) actCache.clear()
  actCache.set(dir, { at: now, data })
  return data
}

export function ago(sec, nowMs) {
  if (!sec) return 'no changes yet'
  const d = Math.floor((nowMs / 1000 - sec) / DAY)
  if (d <= 0) return 'today'
  if (d === 1) return 'yesterday'
  if (d < 14) return `${d} days ago`
  if (d < 90) return `${Math.floor(d / 7)} weeks ago`
  return `${Math.floor(d / 30)} months ago`
}

/** Old = marked parked / archived / old, or no change for OLD_DAYS (only when its Git history is on this laptop). */
export function isOld(p, nowMs) {
  if (p.lane === 'Parked') return true
  return !!(p.act && p.act.last && nowMs / 1000 - p.act.last > OLD_DAYS * DAY)
}

function chart(act, nowMs) {
  if (!act) return '<p class="none">No change history for this project on this laptop.</p>'
  const max = Math.max(1, ...act.weeks)
  const total = act.weeks.reduce((a, b) => a + b, 0)
  const bars = act.weeks
    .map((n, i) => {
      const h = n ? Math.max(5, Math.round((n / max) * 40)) : 2
      return `<rect class="${n ? 'on' : 'off'}" x="${i * 14}" y="${44 - h}" width="10" height="${h}" rx="2"/>`
    })
    .join('')
  return `<div class="chart"><svg viewBox="0 0 110 46" role="img" aria-label="Changes per week, oldest to newest: ${act.weeks.join(', ')}">${bars}</svg><div class="cn"><strong>${total}</strong> changes in ${WEEKS} weeks<br><span>last change ${esc(ago(act.last, nowMs))}</span></div></div>`
}

function list(items, emptyText) {
  if (!items.length) return `<p class="none">${esc(emptyText)}</p>`
  return `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
}

function card(p, owner, nowMs) {
  const link = owner && /^[A-Za-z0-9-]{1,39}$/.test(owner) && safeName(p.repo || '')
    ? `<p class="meta"><a href="https://github.com/${esc(owner)}/${esc(p.repo)}" rel="noopener noreferrer">Open on GitHub</a></p>` : ''
  const status = plainStatus(p.status)
  return `<article class="card">
<h3>${esc(p.project)}</h3>
<div>${p.type ? `<span class="tag">${esc(p.type)}</span>` : ''}${p.visibility ? `<span class="tag">${esc(p.visibility)}</span>` : ''}</div>
<p class="status">${esc(status) || '<span class="none">No status written yet</span>'}</p>
${chart(p.act, nowMs)}
<div class="cap">Lately</div>${list(p.lately.slice(0, 3), 'No notes found yet')}
<div class="cap">Next / open</div>${list(p.next.slice(0, 3), 'Nothing listed')}
<p class="meta">Licence: ${esc(p['licence today'] || '?')} &middot; Backup: ${esc(p.backup || '?')}</p>
${link}
</article>`
}

export function render({ rows, openItems = [], owner = '', generated = '', now = Date.now() }) {
  const live = rows.filter((r) => !isOld(r, now))
  const old = rows.filter((r) => isOld(r, now))
  const names = ['Working', 'Building', 'Idea', ...(live.some((r) => r.lane === 'Unsorted') ? ['Unsorted'] : [])]
  const nav = names.map((l) => `<a href="#lane-${l.toLowerCase()}">${esc(l)} (${live.filter((r) => r.lane === l).length})</a>`).join('')
  const lanes = names.map((lane) => {
    const mine = live.filter((r) => r.lane === lane)
    return `<section class="lane" id="lane-${lane.toLowerCase()}"><h2>${esc(lane)} (${mine.length})</h2>${mine.map((p) => card(p, owner, now)).join('') || '<p class="none">Empty</p>'}</section>`
  }).join('\n')
  const open = openItems.length ? `<section class="open"><h2>Open items</h2>${list(openItems, '')}</section>` : ''
  const oldBox = old.length
    ? `<details class="oldbox"><summary>Show old projects (${old.length})</summary><ul>${old.map((p) => `<li><strong>${esc(p.project)}</strong>${plainStatus(p.status) ? ` &mdash; ${esc(plainStatus(p.status))}` : ''}${p.act ? ` &middot; last change ${esc(ago(p.act.last, now))}` : ''}</li>`).join('')}</ul></details>`
    : ''
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Projects board</title><style>${CSS}</style></head><body><main>
<h1>Projects board</h1>
<p class="sub">${live.length} active projects${old.length ? ` &middot; ${old.length} old folded away` : ''} &middot; built ${esc(generated)}</p>
<nav class="nav" aria-label="Jump to a column">${nav}</nav>
<p class="warn">Private page. It can hold personal notes. Open it only over your private network (Tailscale) and never publish it.</p>
${open}
<div class="lanes">
${lanes}
</div>
${oldBox}</main></body></html>
`
}

/**
 * Builds the page from the vault's projects.md and each project's context.md (and its `git log` for the bars).
 * Returns { html, rows } or { error } (a sentence for the owner that says what to fix). `activity` is only replaced in tests.
 */
export function buildBoard({ vaultDir, reposDir, owner = '', now = new Date(), activity = cachedActivity }) {
  if (!vaultDir || !existsSync(vaultDir)) return { error: 'The vault folder was not found on this laptop. Set "vaultDir" in the Hub settings to the folder that holds projects.md (default: vault-01 next to the Hub).' }
  const md = readSmall(join(vaultDir, 'projects.md'), 1_000_000)
  if (md === null) return { error: 'projects.md was not found in the vault folder (or it is too big).' }
  const t0 = Date.now()
  const rows = parseTable(md).slice(0, MAX_PROJECTS).map((r) => {
    const lane = laneFor(r.status)
    const askGit = lane !== 'Parked' && reposDir && safeName(r.repo || '') && Date.now() - t0 < GIT_BUDGET_MS
    return { ...r, lane, act: askGit ? activity(join(reposDir, r.repo), now.getTime()) : null, ...loadNotes(reposDir, r.repo) }
  })
  if (!rows.length) return { error: 'No project table found in projects.md (it needs a table with a "Project" column).' }
  const openItems = bulletsUnder(md, /open items/i, 8)
  return { html: render({ rows, openItems, owner, generated: now.toISOString().slice(0, 16).replace('T', ' ') + ' UTC', now: now.getTime() }), rows }
}
