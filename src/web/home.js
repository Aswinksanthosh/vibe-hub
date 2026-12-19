'use strict'
// The hub's Settings (this laptop, phones, programs) and the laptop name in the page header. One shortcut per laptop.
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
  d.items.sort((x, y) => ['vibeedit', 'remotetv'].indexOf(x.id) - ['vibeedit', 'remotetv'].indexOf(y.id))
  let cardNo = 0
  for (const s of d.items) {
    const card = document.createElement('section')
    card.className = 'card'
    Gate.item(card, s.installed !== false || s.running, `${s.name} is not installed on this laptop.`, cardNo++ * 220)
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

// ---- Start-up: what starts when the laptop turns on (a switch each) --------------------------------------------------------
function startupRow(name, hint, checked, { disabled = false, ok = true, reason = '', onChange } = {}) {
  const row = document.createElement('label')
  row.className = 'srow'
  const text = document.createElement('span')
  text.className = 'srow-text'
  const nm = document.createElement('span')
  nm.className = 'srow-name'
  nm.textContent = name
  const sm = document.createElement('small')
  sm.textContent = hint
  text.append(nm, sm)
  const box = document.createElement('input')
  box.type = 'checkbox'
  box.className = 'switch'
  box.checked = checked
  box.disabled = disabled
  box.setAttribute('aria-label', `${name} starts with the laptop`)
  box.addEventListener('change', async () => {
    box.disabled = true
    const want = box.checked
    const done = await onChange(want)
    if (done === false) box.checked = !want
    box.disabled = false
  })
  row.append(text, box)
  Gate.item(row, ok, reason)
  return row
}

async function loadStartup() {
  const box = $('hstartlist')
  const st = await api('/api/services/state').catch(() => null)
  box.replaceChildren()
  box.append(startupRow('Vibe Hub', 'Always starts with the laptop. Everything else runs inside it or is started by it.', true, { disabled: true }))
  const note = (text, bad) => {
    $('hstartnote').textContent = text
    $('hstartnote').className = bad ? 'hint small-hint bad' : 'hint small-hint'
  }
  for (const [id, name] of [['vibeedit', 'Vibe Edit'], ['remotetv', 'Remote TV']]) {
    const s = st?.services?.find((x) => x.id === id)
    const installed = !st || !st.supported || s?.installed || s?.running
    const value = st?.startup?.[id]
    const hint = !st?.supported ? 'Only the Windows laptop can change this.' : !installed ? 'Not installed on this laptop.' : value ? 'Starts when the laptop turns on.' : 'Does not start by itself.'
    box.append(
      startupRow(name, hint, Boolean(value), {
        ok: Boolean(st?.supported && installed && value !== null && value !== undefined),
        reason: `${name} is not installed on this laptop (or this is not the Windows laptop).`,
        async onChange(on) {
          try {
            const r = await api('/api/services/startup', { id, on })
            note(r.message)
            loadStartup().catch(() => {})
            return true
          } catch (err) {
            note(err.message, true)
            return false
          }
        },
      }),
    )
  }
  // the PC controls' own start-up action (it runs when the hub starts): open Steam Big Picture
  try {
    const v = await PCK.call('/api/settings')
    if (v.windows) {
      box.append(
        startupRow('Steam Big Picture', 'Opens by itself, once, when the laptop starts.', Boolean(v.values.steamAtStart), {
          async onChange(on) {
            try {
              await PCK.call('/api/settings/save', { changes: { steamAtStart: on } })
              note(`Steam Big Picture will ${on ? '' : 'not '}open when the laptop starts.`)
              return true
            } catch (err) {
              note(err.message, true)
              return false
            }
          },
        }),
      )
    }
  } catch {
    // the PC controls are off or locked behind their PIN: no Steam row
  }
}

registerTab('settings', () => {
  loadStartup().catch(() => {})
  loadDevices().catch(() => {})
  loadLaptop().catch((err) => hSay(err.message, true))
  loadServices().catch(() => {})
  loadGaming().catch(() => {})
  loadPower().catch(() => {})
  loadLpc().catch(() => {})
})
$('hpc').addEventListener('toggle', () => {
  if ($('hpc').open) window.PCSettings?.start()
})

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

// the laptop's name is the page heading: load it right away, on every page
loadLaptop().catch(() => {})
