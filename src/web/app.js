'use strict'
// The pairing key lives in the address (?k=KEY), like the RemotePc page; it is sent in a header, never stored.
const key = new URLSearchParams(location.search).get('k') || ''
const $ = (id) => document.getElementById(id)
const list = $('list')
const statusEl = $('status')
const cards = new Map() // project name -> its elements

if (key) {
  $('manifest').href = `manifest.webmanifest?k=${encodeURIComponent(key)}`
  const ml = $('mindlink')
  if (ml) ml.href = `/mind?k=${encodeURIComponent(key)}`
  const mf = $('mindframe')
  if (mf) mf.src = `/mind?k=${encodeURIComponent(key)}`
}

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
    // the last commit: one short line (branch, when); tap it for the whole message (folded away, never cut)
    const meta = document.createElement('details')
    meta.className = 'log meta'
    const metaSum = document.createElement('summary')
    const metaBody = document.createElement('div')
    metaBody.className = 'log-body'
    meta.append(metaSum, metaBody)
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = 'Pull'
    // what a pull printed: also folded away (its first words are the headline, the rest opens on a tap)
    const result = document.createElement('details')
    result.className = 'log result'
    result.hidden = true
    const resultSum = document.createElement('summary')
    const resultBody = document.createElement('div')
    resultBody.className = 'log-body'
    result.append(resultSum, resultBody)
    el.append(top, meta, btn)
    // Toggle switch to include/skip this repo in "Update & restart"
    const tgl = document.createElement('label')
    tgl.className = 'sync-tgl'
    tgl.title = 'Include in Update & restart'
    const chk = document.createElement('input')
    chk.type = 'checkbox'
    const loadSkip = () => { try { return new Set(JSON.parse(localStorage.getItem('vh_sync_skip') || '[]')) } catch { return new Set() } }
    chk.checked = !loadSkip().has(p.name)
    chk.addEventListener('change', () => {
      const s = loadSkip()
      if (chk.checked) s.delete(p.name)
      else s.add(p.name)
      try { localStorage.setItem('vh_sync_skip', JSON.stringify([...s])) } catch {}
    })
    const knob = document.createElement('span')
    tgl.append(chk, knob)
    top.append(tgl)
    window.vhSkippedRepos = () => [...loadSkip()]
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
    c = { el, name, badge, meta, metaSum, metaBody, btn, result, resultSum, resultBody }
    cards.set(p.name, c)
  }
  const [text, cls] = badgeFor(p)
  c.name.textContent = p.name
  c.badge.textContent = text
  c.badge.className = `badge ${cls}`
  const flags = []
  if (p.dirty) flags.push(`${p.dirty} unsaved change${p.dirty > 1 ? 's' : ''}`)
  if (p.ahead > 0) flags.push(`${p.ahead} not pushed`)
  c.metaSum.textContent = [p.when ? `edited ${p.when}` : '', ...flags].filter(Boolean).join(' · ') || p.branch
  c.metaBody.textContent = [p.branch, p.subject].filter(Boolean).join('\n')
}

function show(name, r) {
  const c = cards.get(name)
  if (!c) return
  c.result.hidden = false
  c.result.className = `log result ${r.ok ? 'ok' : 'bad'}`
  const lines = String(r.message ?? '').split('\n').filter(Boolean)
  c.resultSum.textContent = r.ok ? (r.changed ? 'Updated.' : 'Already up to date.') : lines[0] || 'The pull did not work.'
  c.resultBody.textContent = r.ok ? (r.changed ? r.message : '') : lines.slice(1).join('\n')
  c.result.open = !r.ok && lines.length > 1 // a problem opens by itself so the reason is seen; everything else stays folded
}

const buttons = () => document.querySelectorAll('#sub-projects button')
const lock = (on) => buttons().forEach((b) => (b.disabled = on))

async function load(fetchFirst) {
  lock(true)
  setStatus(fetchFirst ? 'Asking GitHub what is new...' : 'Loading...')
  try {
    const data = await api('/api/projects', { fetch: fetchFirst })
    data.projects.forEach(paint)
    data.projects.forEach((p) => list.append(cards.get(p.name).el)) // the most recently edited project first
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

// Live Mind controller for Vibe Hub: top-bar AI Slime Bot pill + glowing active task + auto tab switch
;(() => {
  const EMOJIS = { idle: '😴', thinking: '🤔', coding: '⚡', testing: '🧪', melting: '🔥', complete: '✨', error: '💥' }
  const chip = $('slimechip')
  const em = $('slimechipem')
  const tx = $('slimechiptxt')
  if (!chip) return
  chip.addEventListener('click', () => { if (typeof showTab === 'function') showTab('reference/mind') })

  // Vertical navigation buttons inside Links tab (Quick Links vs Repos)
  const vnav = $('linksvnav')
  if (vnav) {
    vnav.addEventListener('click', (e) => {
      const btn = e.target.closest('.vnav-btn')
      if (!btn) return
      const target = btn.dataset.vpanel
      vnav.querySelectorAll('.vnav-btn').forEach((b) => b.classList.toggle('active', b === btn))
      for (const id of ['reflinks', 'refrepos']) {
        const p = $(id)
        if (p) p.hidden = id !== target
      }
    })
  }

  let lastAutoTab = ''
  const applyMind = (s) => {
    if (!s || typeof s !== 'object') return
    const ph = s.phase || 'idle'
    chip.dataset.phase = ph
    if (em) em.textContent = EMOJIS[ph] || '✨'
    const head = (s.headline || s.thought || s.detail || '').trim()
    if (tx) tx.textContent = (head || (ph === 'idle' ? 'Ready' : ph)).slice(0, 60)

    // Render Live Mind visual canvas (comparison / flowchart) OR per-chat status inside Tasks
    const lm = $('livemindbox')
    if (lm) {
      if (s.canvas && s.canvas.title) {
        lm.hidden = false
        lm.className = 'refbox livemind-box lm-canvas' + (s.canvas.status === 'active' ? ' task-live-glow' : '')
        lm.innerHTML = ''
        const top = document.createElement('div')
        top.className = 'lm-canvas-top'
        top.textContent = s.canvas.title
        lm.appendChild(top)
        if (Array.isArray(s.canvas.train) && s.canvas.train.length) {
          const track = document.createElement('div')
          track.className = 'lm-train'
          for (const car of s.canvas.train) {
            const el = document.createElement('div')
            el.className = `lm-car is-${car.status}`
            const ico = car.status === 'done' ? '✅' : car.status === 'active' ? '⚡' : '⬜'
            el.textContent = `${ico} ${car.text}`
            track.appendChild(el)
          }
          lm.appendChild(track)
        } else if (Array.isArray(s.canvas.columns) && s.canvas.columns.length) {
          const arr = document.createElement('div')
          arr.className = 'lm-arrow'
          arr.textContent = '↓'
          lm.appendChild(arr)
          const cols = document.createElement('div')
          cols.className = 'lm-cols'
          for (const c of s.canvas.columns) {
            const box = document.createElement('div')
            box.className = 'lm-col'
            const h = document.createElement('h4')
            h.textContent = c.heading || ''
            box.appendChild(h)
            const ul = document.createElement('ul')
            for (const it of (c.items || [])) {
              const li = document.createElement('li')
              li.textContent = it
              ul.appendChild(li)
            }
            box.appendChild(ul)
            cols.appendChild(box)
          }
          lm.appendChild(cols)
        }
        if (s.canvas.status === 'done') {
          const done = document.createElement('div')
          done.className = 'lm-done-badge'
          done.textContent = '✓ Done'
          lm.appendChild(done)
        }
        lm.dataset.cid = s.canvas.id || ''
        const wn = $('whatsnextbox')
        if (wn) {
          const items = Array.isArray(s.canvas.next) ? s.canvas.next : []
          if (items.length) {
            wn.hidden = false
            wn.innerHTML = '<div class="wn-hdr">👉 What\'s Next</div>'
            const list = document.createElement('div')
            list.className = 'wn-list'
            for (const it of items) {
              const row = document.createElement('div')
              row.className = 'wn-item'
              row.textContent = it
              list.appendChild(row)
            }
            wn.appendChild(list)
          } else {
            wn.hidden = true
          }
        }
      } else if (head && ph !== 'idle') {
        lm.hidden = false
        lm.className = 'refbox livemind-box task-live-glow'
        lm.innerHTML = `<div class="lm-hdr"><span>${EMOJIS[ph] || '✨'} Live Mind (This Chat)</span><span class="lm-ph">${ph}</span></div><div class="lm-txt"></div>`
        lm.querySelector('.lm-txt').textContent = head
      } else if (head) {
        lm.hidden = false
        lm.className = 'refbox livemind-box'
        lm.innerHTML = `<div class="lm-hdr"><span>✅ Live Mind (Last Chat)</span><span class="lm-ph">done</span></div><div class="lm-txt"></div>`
        lm.querySelector('.lm-txt').textContent = head
      }
    }

    // Highlight & auto-open active task inside Reference -> Tasks
    const active = (s.tasks || []).find((t) => t.status === 'active')
    const box = $('reftasks')
    if (box) {
      box.querySelectorAll('.task-live-glow').forEach((el) => el.classList.remove('task-live-glow'))
      if (active && active.title) {
        const needle = active.title.toLowerCase().slice(0, 24)
        for (const el of box.querySelectorAll('li, details, .task-item, .ref-item')) {
          if (el.textContent && el.textContent.toLowerCase().includes(needle)) {
            el.classList.add('task-live-glow')
            if (el.tagName === 'DETAILS') el.open = true
            break
          }
        }
      }
    }

    // Auto-switch tab when Live Mind requests it
    if (s.tab && s.tab !== lastAutoTab && typeof showTab === 'function') {
      lastAutoTab = s.tab
      showTab(s.tab)
    }
  }

  let bootSeen = ''
  const connectMind = () => {
    try {
      const k = new URLSearchParams(location.search).get('k') || ''
      const url = k ? `/api/mind/stream?k=${encodeURIComponent(k)}` : '/api/mind/stream'
      const es = new EventSource(url)
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data)
          if (data.bootId) {
            if (bootSeen && data.bootId !== bootSeen) return location.reload()
            bootSeen = data.bootId
          }
          applyMind(data)
        } catch {}
      }
    } catch {}
  }
  connectMind()
})()
