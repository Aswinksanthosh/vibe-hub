'use strict'
// The Services tab. Shares `api` and `$` (app.js) and `registerTab` (tabs.js).
const sstatus = $('sstatus')
const slist = $('slist')
let working = false
const picked = new Set() // the apps ticked for "Restart selected"

function updatePick() {
  const n = picked.size
  $('sapps').textContent = n ? `Restart selected (${n})` : 'Restart selected'
  $('sapps').dataset.off = n ? '' : '1'
  $('sapps').disabled = working || !n
}

function sSay(text, bad = false) {
  sstatus.textContent = text
  sstatus.className = bad ? 'bad' : ''
}

function sLock(on) {
  working = on
  document.querySelectorAll('#sub-services button').forEach((b) => (b.disabled = on || b.dataset.off === '1'))
  document.querySelectorAll('#sub-services input[type=checkbox]').forEach((b) => (b.disabled = on || b.dataset.off === '1'))
}

let lastData = null

function paintServices(data) {
  lastData = data
  slist.replaceChildren()
  updatePick()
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
    // a tick box: which apps "Restart selected" will restart
    const pick = document.createElement('input')
    pick.type = 'checkbox'
    pick.className = 'pick'
    pick.setAttribute('aria-label', `Select ${s.name}`)
    pick.checked = picked.has(s.id)
    pick.dataset.off = s.installed ? '' : '1'
    pick.disabled = !s.installed
    pick.addEventListener('change', () => {
      pick.checked ? picked.add(s.id) : picked.delete(s.id)
      updatePick()
    })
    top.append(pick, name, badge)
    // "start when the laptop turns on": a switch for each app that has one (the hub itself is always on)
    const sw = document.createElement('label')
    sw.className = 'startsw'
    const box = document.createElement('input')
    box.type = 'checkbox'
    const state = data.startup?.[s.id]
    const always = s.id === 'hub'
    box.checked = always ? true : state === true
    box.disabled = always || state === null || state === undefined
    box.dataset.off = box.disabled ? '1' : ''
    const label = document.createElement('span')
    label.textContent = always ? 'Starts with the laptop (always on)' : state === null || state === undefined ? 'Start with the laptop (not available)' : 'Start with the laptop'
    box.addEventListener('change', async () => {
      box.disabled = true
      try {
        const r = await api('/api/services/startup', { id: s.id, on: box.checked })
        sSay(r.message)
      } catch (err) {
        box.checked = !box.checked
        sSay(err.message, true)
      }
      box.disabled = false
    })
    sw.append(box, label)
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = s.running ? 'Restart' : 'Start'
    btn.disabled = !s.installed
    btn.dataset.off = s.installed ? '' : '1'
    btn.addEventListener('click', () => restart(s))
    card.append(top, sw, btn)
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
  if (!picked.size) return
  const names = [...picked].join(', ')
  if (!confirm(`Restart only these apps: ${names}?`)) return
  sLock(true)
  sSay('Restarting the selected apps...')
  try {
    const data = await api('/api/services/restart-selected', { ids: [...picked] })
    const failed = data.results.filter((r) => !r.ok)
    sSay(failed.length ? failed.map((r) => `${r.id}: ${r.message}`).join('\n') : 'All restarted.', failed.length > 0)
    await waitBack()
  } catch {
    sSay('Lost contact while restarting. Waiting for the laptop...')
    await waitBack()
  }
  sLock(false)
}

// "Hub only at startup": switches off "start with the laptop" for every app that has the switch on (the hub itself is always on); nothing is stopped now
$('shub').addEventListener('click', async () => {
  const ids = Object.entries(lastData?.startup ?? {}).filter(([, on]) => on === true).map(([id]) => id)
  if (!ids.length) return sSay('Nothing else is set to start with the laptop.')
  if (!confirm(`From now on only the Hub starts with the laptop. Switch off: ${ids.join(', ')}?`)) return
  sLock(true)
  const failed = []
  for (const id of ids) {
    try {
      await api('/api/services/startup', { id, on: false })
    } catch (err) {
      failed.push(`${id}: ${err.message}`)
    }
  }
  sSay(failed.length ? failed.join('\n') : 'Done. Only the Hub starts with the laptop. Apps that are running now keep running.', failed.length > 0)
  await sLoad()
  sLock(false)
})
$('sapps').addEventListener('click', restartApps)
$('ssel').addEventListener('click', () => {
  const boxes = [...document.querySelectorAll('#slist input.pick')].filter((b) => !b.disabled)
  const all = boxes.length && boxes.every((b) => b.checked)
  boxes.forEach((b) => {
    b.checked = !all
    b.dispatchEvent(new Event('change'))
  })
  $('ssel').textContent = all ? 'Select all' : 'Select none'
})
registerTab('services', sLoad)

// the Diary App button opens the diary served by this hub at /diary/ (the key goes in once, then a cookie keeps it)
if ($('fnlink')) $('fnlink').href = `/diary/?k=${encodeURIComponent(key)}`
if ($('prlink')) $('prlink').href = `/prplan/?k=${encodeURIComponent(key)}`
if ($('bdlink')) $('bdlink').href = `/board/?k=${encodeURIComponent(key)}`
