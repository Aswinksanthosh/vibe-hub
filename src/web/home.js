'use strict'
// Home (tiles, quick buttons) and the hub's part of Settings (this laptop, phones, programs). One shortcut per laptop.
let pickedTheme = 'auto'

function hSay(text, bad = false) {
  $('hnote').textContent = text
  $('hnote').className = bad ? 'hint small-hint bad' : 'hint small-hint'
}

async function loadLaptop() {
  const d = await api('/api/laptop/get')
  $('hname').textContent = d.name
  document.title = `Vibe Hub · ${d.name}`
  $('hnameinput').value = d.name
  pickedTheme = d.theme
  const box = $('hcolours')
  box.replaceChildren()
  const paint = () => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.id === (pickedTheme === 'auto' ? d.shown : pickedTheme))))
  for (const t of d.themes) {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.id = t.id
    b.title = t.label
    b.setAttribute('role', 'radio')
    b.setAttribute('aria-label', t.label)
    b.style.background = t.accent
    b.addEventListener('click', () => {
      pickedTheme = t.id
      paint()
    })
    box.append(b)
  }
  paint()
}

async function loadServices() {
  const d = await api('/api/links/list')
  const box = $('hlist')
  box.replaceChildren()
  const tiles = $('htiles')
  d.items.sort((x, y) => ['vibeedit', 'remotetv'].indexOf(x.id) - ['vibeedit', 'remotetv'].indexOf(y.id))
  tiles.replaceChildren()
  // the PC controls are part of the hub: this tile just opens that tab
  const pcTile = document.createElement('button')
  pcTile.type = 'button'
  pcTile.className = 'tile'
  const pcName = document.createElement('span')
  pcName.className = 'tile-name'
  pcName.textContent = 'This PC'
  const pcState = document.createElement('span')
  pcState.className = 'tile-state ok'
  pcState.textContent = 'controls'
  pcTile.append(pcName, pcState)
  pcTile.addEventListener('click', () => showTab('pc'))
  tiles.append(pcTile)
  for (const s of d.items) {
    const dot = s.url ? (s.running ? 'ok' : s.running === false ? 'down' : '') : ''
    const label = s.url ? (s.running === false ? 'stopped' : 'running') : 'tap to set up'
    const tile = document.createElement(s.url ? 'a' : 'button')
    tile.className = `tile${s.url ? '' : ' off'}`
    if (s.url) tile.href = s.url
    else {
      tile.type = 'button'
      tile.addEventListener('click', () => {
        $('hprog').open = true
        $('hprog').scrollIntoView({ block: 'start' })
      })
    }
    const nm = document.createElement('span')
    nm.className = 'tile-name'
    nm.textContent = s.name
    const st = document.createElement('span')
    st.className = `tile-state ${dot}`
    st.textContent = label
    tile.append(nm, st)
    tiles.append(tile)

    const card = document.createElement('section')
    card.className = 'card'
    const top = document.createElement('div')
    top.className = 'top'
    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = s.name
    const badge = document.createElement('span')
    badge.className = `badge ${s.running ? 'ok' : s.running === false ? 'down' : ''}`
    badge.textContent = s.running ? 'running' : s.running === false ? (s.installed ? 'stopped' : 'not installed') : ''
    top.append(name, badge)
    card.append(top)
    if (s.startup !== null && s.startup !== undefined) {
      const label = document.createElement('label')
      label.className = 'switch'
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.checked = s.startup
      const text = document.createElement('span')
      text.textContent = 'Start when the laptop turns on'
      label.append(box, text)
      box.addEventListener('change', async () => {
        box.disabled = true
        try {
          const r = await api('/api/services/startup', { id: s.id, on: box.checked })
          hSay(r.message)
        } catch (err) {
          box.checked = !box.checked
          hSay(err.message, true)
        }
        box.disabled = false
      })
      card.append(label)
    }
    if (s.url) {
      const row = document.createElement('div')
      row.className = 'svc-row'
      const open = document.createElement('a')
      open.className = 'btn'
      open.href = s.url
      open.textContent = `Open ${s.name}`
      const change = document.createElement('button')
      change.type = 'button'
      change.className = 'small'
      change.textContent = 'Change link'
      row.append(open, change)
      card.append(row)
      change.addEventListener('click', async () => {
        if (!confirm(`Forget the saved link for ${s.name}?`)) return
        await api('/api/links/clear', { id: s.id }).catch(() => {})
        loadServices()
      })
    } else {
      if (s.auto) {
        const auto = document.createElement('button')
        auto.type = 'button'
        auto.className = 'primary wide'
        auto.textContent = `Set up the Open button for ${s.name} (automatic)`
        auto.addEventListener('click', async () => {
          auto.disabled = true
          try {
            await api('/api/links/auto', { id: s.id })
            loadServices()
            loadDevices().catch(() => {})
          } catch (err) {
            auto.disabled = false
            hSay(err.message, true)
          }
        })
        card.append(auto)
      }
      const input = document.createElement('input')
      input.type = 'text'
      input.autocomplete = 'off'
      input.placeholder = `Paste the address of ${s.name} (ends with ?k=...)`
      const save = document.createElement('button')
      save.type = 'button'
      save.className = 'primary wide'
      save.textContent = 'Save link'
      const note = document.createElement('p')
      note.className = 'hint small-hint'
      note.textContent = `Open ${s.name} once the way you do now, copy its address from the browser, and paste it here. You only do this once.`
      save.addEventListener('click', async () => {
        try {
          await api('/api/links/set', { id: s.id, url: input.value })
          loadServices()
        } catch (err) {
          note.textContent = err.message
          note.className = 'hint small-hint bad'
        }
      })
      card.append(input, save, note)
    }
    box.append(card)
  }
  const hub = document.createElement('p')
  hub.className = 'hint small-hint'
  hub.textContent = 'Vibe Hub (this page) always starts with the laptop. It has no switch.'
  box.append(hub)
}

$('hsave').addEventListener('click', async () => {
  try {
    await api('/api/laptop/set', { name: $('hnameinput').value, theme: pickedTheme })
    hSay('Saved. Reloading to show the new colour...')
    setTimeout(() => location.reload(), 600)
  } catch (err) {
    hSay(err.message, true)
  }
})

const ago = (ms) => {
  if (!ms) return 'never seen'
  const m = Math.round((Date.now() - ms) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`
}

async function loadDevices() {
  const d = await api('/api/devices/list')
  const box = $('hdevlist')
  box.replaceChildren()
  for (const app of d.apps) {
    const h = document.createElement('h3')
    h.textContent = app.name
    box.append(h)
    if (!app.phones.length) {
      const none = document.createElement('p')
      none.className = 'hint small-hint'
      none.textContent = 'No paired phones.'
      box.append(none)
      continue
    }
    for (const p of app.phones) {
      const row = document.createElement('div')
      row.className = 'rep-row planline'
      const info = document.createElement('div')
      info.className = 'file-info'
      const mine = app.id === 'hub' && p.id === d.thisId
      info.textContent = `${p.label}${mine ? ' (this phone)' : ''} · ${p.connected ? 'connected' : ago(p.lastSeen)}`
      const del = document.createElement('button')
      del.type = 'button'
      del.className = 'small danger'
      del.textContent = 'Forget'
      del.addEventListener('click', async () => {
        const warn = mine ? '\n\nThis is the phone you are using now. The hub will stop answering it until you pair it again.' : ''
        if (!confirm(`Forget "${p.label}" in ${app.name}?${warn}`)) return
        await api('/api/devices/forget', { app: app.id, id: p.id }).catch(() => {})
        loadDevices().catch(() => {})
      })
      row.append(info, del)
      box.append(row)
    }
    const all = document.createElement('button')
    all.type = 'button'
    all.className = 'small danger wide'
    all.textContent = `Forget all in ${app.name}`
    all.addEventListener('click', async () => {
      const warn = app.id === 'hub' ? '\n\nThis includes the phone you are using now: the hub will stop answering it until you pair it again.' : ''
      if (!confirm(`Forget ALL phones in ${app.name}?${warn}`)) return
      await api('/api/devices/forget-all', { app: app.id }).catch(() => {})
      loadDevices().catch(() => {})
    })
    box.append(all)
  }
}

registerTab('home', () => {
  loadLaptop().catch((err) => hSay(err.message, true))
  loadServices().catch(() => {})
})
registerTab('settings', () => {
  loadDevices().catch(() => {})
  loadLaptop().catch((err) => hSay(err.message, true))
  loadServices().catch(() => {})
})
$('hpc').addEventListener('toggle', () => {
  if ($('hpc').open) window.PCSettings?.start()
})

// the things used most, one tap from Home
async function pcQuick(action) {
  try {
    const j = await PCK.call('/api/do', { action })
    PCK.say(j.message || 'Done.')
  } catch (err) {
    if (err.code === 'pin') {
      PCK.say('The PC controls need your PIN: open the PC tab.', true)
      showTab('pc')
    } else PCK.say(err.message, true)
  }
}
$('qlock').addEventListener('click', () => pcQuick('lock'))
$('qscreen').addEventListener('click', () => pcQuick('screen_off'))
$('qpull').addEventListener('click', () => {
  showTab('projects')
  pullAll()
})
$('qrestart').addEventListener('click', () => $('eall').click())

// add another phone: a QR code with a new pairing key (only a paired phone can ask for it)
$('haddphone').addEventListener('click', async () => {
  const out = $('hqr')
  out.replaceChildren()
  try {
    const j = await api('/api/phones/add', { name: 'Phone' })
    const img = document.createElement('img')
    img.alt = 'QR code: scan it with the new phone\'s camera'
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(j.svg)}`
    const note = document.createElement('p')
    note.className = 'hint small-hint'
    note.textContent = 'Scan this with the new phone and tap the link. Do not share this picture: it is the key to your laptop. It disappears when you leave this page.'
    out.append(img, note)
    loadDevices().catch(() => {})
  } catch (err) {
    out.textContent = err.message
  }
})
