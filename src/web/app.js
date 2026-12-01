'use strict'
// The pairing key lives in the address (?k=KEY), like the RemotePc page; it is sent in a header, never stored.
const key = new URLSearchParams(location.search).get('k') || ''
const $ = (id) => document.getElementById(id)
const list = $('list')
const statusEl = $('status')
const cards = new Map() // project name -> its elements

if (key) $('manifest').href = `manifest.webmanifest?k=${encodeURIComponent(key)}`

function setStatus(text, bad = false) {
  statusEl.textContent = text
  statusEl.className = bad ? 'bad' : ''
}

async function api(path, body = {}) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`)
  return data
}

function badgeFor(p) {
  if (p.behind > 0) return [`${p.behind} new`, 'behind']
  if (p.behind === 0 && p.fetched !== false) return ['up to date', 'ok']
  if (p.behind === null) return ['no upstream', '']
  return ['not checked', '']
}

function paint(p) {
  let c = cards.get(p.name)
  if (!c) {
    const el = document.createElement('section')
    el.className = 'card'
    const top = document.createElement('div')
    top.className = 'top'
    const name = document.createElement('span')
    name.className = 'name'
    const badge = document.createElement('span')
    badge.className = 'badge'
    top.append(name, badge)
    const meta = document.createElement('div')
    meta.className = 'meta'
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = 'Pull'
    const result = document.createElement('div')
    result.className = 'result'
    el.append(top, meta, btn)
    if (p.service) {
      // A project that runs as a background program also gets Restart and Update & restart (shown in the progress card at the top).
      const row = document.createElement('div')
      row.className = 'row svc-row'
      const restart = document.createElement('button')
      restart.type = 'button'
      restart.className = 'pbtn'
      restart.textContent = 'Restart'
      restart.addEventListener('click', () => startRun({ only: p.name, pull: false }, `Restart ${p.name}? It is unavailable for about half a minute.`))
      const both = document.createElement('button')
      both.type = 'button'
      both.className = 'pbtn primary'
      both.textContent = 'Update & restart'
      both.addEventListener('click', () => startRun({ only: p.name }, `Pull the newest code for ${p.name} and restart it? It is unavailable for about half a minute.`))
      row.append(restart, both)
      el.append(row)
    }
    el.append(result)
    btn.addEventListener('click', () => pullOne(p.name))
    list.append(el)
    c = { el, name, badge, meta, btn, result }
    cards.set(p.name, c)
  }
  const [text, cls] = badgeFor(p)
  c.name.textContent = p.name
  c.badge.textContent = text
  c.badge.className = `badge ${cls}`
  const parts = [p.branch, p.subject && `"${p.subject}"`, p.when]
  if (p.dirty) parts.push(`${p.dirty} unsaved change${p.dirty > 1 ? 's' : ''} on the laptop`)
  if (p.ahead > 0) parts.push(`${p.ahead} not pushed`)
  c.meta.textContent = parts.filter(Boolean).join(' · ')
}

function show(name, r) {
  const c = cards.get(name)
  if (!c) return
  c.result.className = `result ${r.ok ? 'ok' : 'bad'}`
  c.result.textContent = r.ok ? (r.changed ? 'Updated.\n' : 'Already up to date.') + (r.changed ? r.message : '') : r.message
}

const buttons = () => document.querySelectorAll('#sub-projects button')
const lock = (on) => buttons().forEach((b) => (b.disabled = on))

async function load(fetchFirst) {
  lock(true)
  setStatus(fetchFirst ? 'Asking GitHub what is new...' : 'Loading...')
  try {
    const data = await api('/api/projects', { fetch: fetchFirst })
    data.projects.forEach(paint)
    setStatus(data.projects.length ? `${data.projects.length} projects in ${data.root}` : `No Git projects found in ${data.root}`)
  } catch (err) {
    setStatus(err.message, true)
  }
  lock(false)
}

async function pullOne(name) {
  lock(true)
  setStatus(`Pulling ${name}...`)
  try {
    const data = await api('/api/pull', { name })
    paint(data.project)
    show(name, data.result)
    setStatus(data.result.changed && /vibe-hub/i.test(name) ? 'Updated. The hub restarts itself, so wait a few seconds.' : '')
  } catch (err) {
    setStatus(err.message, true)
  }
  lock(false)
}

async function pullAll() {
  lock(true)
  setStatus('Pulling every project...')
  try {
    const data = await api('/api/pull-all')
    data.projects.forEach(paint)
    data.results.forEach((r) => show(r.name, r))
    const updated = data.results.filter((r) => r.changed).length
    const failed = data.results.filter((r) => !r.ok).length
    setStatus(`${updated} updated, ${failed} failed, ${data.results.length - updated - failed} already up to date.`, failed > 0)
  } catch (err) {
    setStatus(err.message, true)
  }
  lock(false)
}

$('refresh').addEventListener('click', () => load(true))
$('all').addEventListener('click', pullAll)
if (key) load(true)
else setStatus('Open the pairing link from your laptop (run Pair-Phone.cmd and scan the QR code).', true)
