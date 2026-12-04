'use strict'
// The Services tab. Shares `api` and `$` (app.js) and `registerTab` (tabs.js).
const sstatus = $('sstatus')
const slist = $('slist')
let working = false

function sSay(text, bad = false) {
  sstatus.textContent = text
  sstatus.className = bad ? 'bad' : ''
}

function sLock(on) {
  working = on
  document.querySelectorAll('#sub-services button').forEach((b) => (b.disabled = on || b.dataset.off === '1'))
}

function paintServices(data) {
  slist.replaceChildren()
  if (!data.supported) {
    sSay('Services can only be restarted on the Windows laptop.', true)
    return
  }
  let n = 0
  for (const s of data.services) {
    const card = document.createElement('section')
    card.className = 'card'
    Gate.item(card, s.installed || s.running, `${s.name} is not installed on this laptop.`, n++ * 220)
    const top = document.createElement('div')
    top.className = 'top'
    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = s.name
    const badge = document.createElement('span')
    badge.className = `badge ${s.running ? 'ok' : s.installed ? 'down' : ''}`
    badge.textContent = s.running ? 'running' : s.installed ? 'stopped' : 'not installed'
    top.append(name, badge)
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = s.running ? 'Restart' : 'Start'
    btn.disabled = !s.installed
    btn.dataset.off = s.installed ? '' : '1'
    btn.addEventListener('click', () => restart(s))
    card.append(top, btn)
    slist.append(card)
  }
}

async function sLoad() {
  try {
    paintServices(await api('/api/services/state'))
  } catch (err) {
    sSay(err.message, true)
  }
}

// After the hub restarts the page loses contact for a moment: wait until it answers again.
async function waitBack() {
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000))
    try {
      paintServices(await api('/api/services/state'))
      return true
    } catch {
      sSay(`Waiting for the laptop to answer again... ${(i + 1) * 2}s`)
    }
  }
  return false
}

async function restart(s) {
  sLock(true)
  sSay(`Restarting ${s.name}...`)
  try {
    const data = await api('/api/services/restart', { id: s.id })
    const r = data.results[0]
    sSay(r.message, !r.ok)
    if (r.self) await waitBack()
    else await sLoad()
  } catch {
    sSay('Lost contact while restarting. Waiting for the laptop...')
    await waitBack()
  }
  sLock(false)
}

async function restartApps() {
  if (!confirm('Restart Remote TV, Vibe Edit and Vibe Hub (the PC controls are inside it)?')) return
  sLock(true)
  sSay('Restarting the apps (about 20 seconds)...')
  try {
    const data = await api('/api/services/restart-apps')
    const failed = data.results.filter((r) => !r.ok)
    sSay(failed.length ? failed.map((r) => `${r.id}: ${r.message}`).join('\n') : 'All restarted.', failed.length > 0)
    await waitBack()
  } catch {
    sSay('Lost contact while restarting. Waiting for the laptop...')
    await waitBack()
  }
  sLock(false)
}

$('sapps').addEventListener('click', restartApps)
registerTab('services', sLoad)

// the Diary App button opens the diary served by this hub at /diary/ (the key goes in once, then a cookie keeps it)
if ($('fnlink')) $('fnlink').href = `/diary/?k=${encodeURIComponent(key)}`
if ($('prlink')) $('prlink').href = `/prplan/?k=${encodeURIComponent(key)}`
