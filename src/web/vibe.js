'use strict'
// The Vibe Edit tab. Shares `key`, `api` and `$` with app.js (loaded first).
const vstatus = $('vstatus')
let polling = false
let loadedOnce = false

function vSay(text, bad = false) {
  vstatus.textContent = text
  vstatus.className = bad ? 'bad' : ''
}

function showTab(name) {
  const vibe = name === 'vibe'
  $('tab-projects').hidden = vibe
  $('tab-vibe').hidden = !vibe
  $('tab-projects-btn').setAttribute('aria-selected', String(!vibe))
  $('tab-vibe-btn').setAttribute('aria-selected', String(vibe))
  if (vibe && !loadedOnce) {
    loadedOnce = true
    vLoad()
  }
}

function showReport(text) {
  $('vout').textContent = text
  $('vresult').hidden = false
  $('vresult').scrollIntoView({ block: 'start' })
}

function when(ms) {
  const m = Math.round((Date.now() - ms) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  return m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`
}

function paintReports(list) {
  const box = $('vreports')
  box.replaceChildren()
  if (!list.length) {
    const p = document.createElement('p')
    p.className = 'hint'
    p.textContent = 'None yet.'
    box.append(p)
  }
  for (const r of list) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'rep'
    b.append(document.createTextNode(r.title))
    const small = document.createElement('small')
    small.textContent = when(r.at)
    b.append(small)
    b.addEventListener('click', async () => {
      try {
        showReport((await api('/api/vibe/report', { id: r.id })).report)
      } catch (err) {
        vSay(err.message, true)
      }
    })
    box.append(b)
  }
}

async function vLoad() {
  try {
    const s = await api('/api/vibe/state')
    paintReports(s.reports)
    if (!s.available) vSay('vibe-edit was not found next to the other projects. Clone it into the same folder and run its Install.cmd.', true)
    else if (s.running) follow(s.running.id)
  } catch (err) {
    vSay(err.message, true)
  }
}

async function follow(id) {
  if (polling) return
  polling = true
  $('vgo').disabled = true
  try {
    for (;;) {
      const j = await api('/api/vibe/job', { id })
      if (j.status === 'running') {
        vSay(`Working... ${j.seconds}s  ${j.progress}`)
        await new Promise((r) => setTimeout(r, 2500))
        continue
      }
      if (j.status === 'done') {
        vSay('Done.')
        showReport(j.report)
        paintReports((await api('/api/vibe/state')).reports)
      } else vSay(j.error || 'Failed.', true)
      break
    }
  } catch (err) {
    vSay(`${err.message} (the laptop may still be working: reopen this tab in a minute)`, true)
  }
  polling = false
  $('vgo').disabled = false
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the older way
  }
  const ta = document.createElement('textarea')
  ta.className = 'offscreen'
  ta.value = text
  document.body.append(ta)
  ta.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  ta.remove()
  return ok
}

$('tab-projects-btn').addEventListener('click', () => showTab('projects'))
$('tab-vibe-btn').addEventListener('click', () => showTab('vibe'))
$('vgo').addEventListener('click', async () => {
  const url = $('vurl').value.trim()
  if (!url) return vSay('Paste a video link first.', true)
  $('vresult').hidden = true
  vSay('Sending to the laptop...')
  try {
    const r = await api('/api/vibe/analyze', { url, lang: $('vlang').value })
    follow(r.id)
  } catch (err) {
    vSay(err.message, true)
  }
})
$('vcopy').addEventListener('click', async () => {
  const ok = await copyText($('vout').textContent)
  vSay(ok ? 'Copied. Paste it into your Claude chat.' : 'Could not copy automatically: touch and hold the text to select it.', !ok)
})
if (location.hash === '#vibe') showTab('vibe')
