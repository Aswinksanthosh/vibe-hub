'use strict'
// The Project Manager part of the top menu: made for the OWNER to read (an AI reads the vault and context.md instead).
// Four small tabs: Overview (short sentences and two simple graphs), Checklist, Repos (names saved for later) and Projects (the board).
const PM_TABS = ['overview', 'todo', 'repos', 'projects']
let pmCurrent = 'overview'
let boardLoaded = false
let introLoaded = false

const LANE_ORDER = ['Idea', 'Building', 'Working', 'Parked', 'Unsorted']

async function loadOverview() {
  const note = $('ov-note')
  note.textContent = ''
  try {
    const d = await api('/api/overview')
    const says = $('ov-says')
    says.textContent = ''
    for (const s of d.sentences) {
      const p = document.createElement('p')
      p.textContent = s
      says.append(p)
    }
    const lanes = $('ov-lanes')
    lanes.textContent = ''
    const present = LANE_ORDER.filter((k) => d.lanes[k])
    const max = Math.max(1, ...present.map((k) => d.lanes[k]))
    for (const k of present) {
      const row = document.createElement('div')
      row.className = 'ov-bar'
      const label = document.createElement('span')
      label.textContent = k
      const track = document.createElement('div')
      track.className = 'ov-track'
      const fill = document.createElement('i')
      fill.className = 'lane-' + k
      fill.style.width = Math.max(6, Math.round((d.lanes[k] / max) * 100)) + '%'
      track.append(fill)
      const n = document.createElement('b')
      n.textContent = String(d.lanes[k])
      row.append(label, track, n)
      lanes.append(row)
    }
    if (!present.length) lanes.textContent = 'No project list found in the vault yet.'
    const next = $('ov-next')
    next.textContent = ''
    for (const t of d.todo.next) {
      const li = document.createElement('li')
      const title = document.createElement('span')
      title.textContent = String(t.title).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      const cat = document.createElement('small')
      cat.textContent = t.cat
      li.append(title, cat)
      next.append(li)
    }
    if (!d.todo.next.length) {
      const li = document.createElement('li')
      li.textContent = d.todo.total ? 'Nothing left to do. Nice.' : 'Your checklist is empty.'
      next.append(li)
    }
  } catch (err) {
    note.textContent = err.message
  }
}

// The intro for a new AI chat: one line + the last 48 hours. Shown so you can read what you are about to paste, then copied with one tap.
async function loadIntro() {
  const out = $('intro-text')
  const btn = $('intro-copy')
  const note = $('intro-note')
  out.textContent = 'Reading your projects…'
  try {
    const d = await api('/api/intro')
    out.textContent = d.text
    btn.disabled = false
    note.textContent = 'Only commit titles are used, never file contents. The private vault is left out.'
  } catch (err) {
    out.textContent = ''
    note.textContent = err.message
  }
}
$('intro-card').addEventListener('toggle', () => {
  if ($('intro-card').open && !introLoaded) {
    introLoaded = true
    loadIntro()
  }
})
$('intro-copy').addEventListener('click', async () => {
  const ok = await window.PCK?.copyText($('intro-text').textContent)
  $('intro-note').textContent = ok ? 'Copied. Paste it as your first message.' : 'Could not copy here. Press and hold the text above to copy it.'
})

function showPm(name) {
  if (!PM_TABS.includes(name)) name = 'overview'
  pmCurrent = name
  document.querySelectorAll('[data-pm]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.pm === name)))
  for (const t of PM_TABS) $('pm-' + t).hidden = t !== name
  if (name === 'overview') loadOverview()
  else if (name === 'todo' || name === 'repos') {
    if (!Lists.pending(name)) Lists.load(name)
  } else if (!boardLoaded) {
    boardLoaded = true
    const frame = $('board-frame')
    frame.src = `/board/?k=${encodeURIComponent(key)}`
    frame.hidden = false
  }
  try {
    localStorage.setItem('hub-pm', name)
  } catch {
    // just not remembered
  }
}
document.querySelectorAll('[data-pm]').forEach((b) => b.addEventListener('click', () => showPm(b.dataset.pm)))

// every time the Project Manager is opened again, its page is read again (an AI may have changed the files meanwhile)
window.PM = { shown: () => showPm(pmCurrent) }
registerTab('board', () => {
  let want = 'overview'
  try {
    want = localStorage.getItem('hub-pm') || 'overview'
  } catch {
    want = 'overview'
  }
  showPm(want)
})
