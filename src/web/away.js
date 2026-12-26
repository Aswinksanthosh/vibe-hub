'use strict'
// The Away tab. Shares `api`, `$` (app.js) and `registerTab` (tabs.js) as page-wide names.
let aUntil = 0
let aGpu = 'none'
let aTimer = 0

function aSay(text, bad = false) {
  $('astatus').textContent = text
  $('astatus').className = bad ? 'bad' : ''
}

function aLeft() {
  const m = Math.max(0, Math.round((aUntil - Date.now()) / 60000))
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`
}

function row(dl, name, value) {
  const dt = document.createElement('dt')
  dt.textContent = name
  const dd = document.createElement('dd')
  dd.textContent = value
  dl.append(dt, dd)
}

function paintSteps(steps) {
  const ul = $('asteps')
  ul.replaceChildren()
  for (const s of steps || []) {
    const li = document.createElement('li')
    li.className = s.ok ? 'ok' : 'bad'
    li.append(document.createTextNode(s.label))
    if (s.message) {
      const small = document.createElement('small')
      small.textContent = s.message
      li.append(small)
    }
    ul.append(li)
  }
}

function paintAway(s) {
  const dl = $('acurrent')
  dl.replaceChildren()
  if (!s.supported) {
    aSay('Away mode only works on the Windows laptop.', true)
    $('acontrols').hidden = true
    return
  }
  const c = s.current
  row(dl, 'Closing the lid', c.lid ?? `unknown${c.lidWhy ? ` (${c.lidWhy})` : ''}`)
  row(dl, 'Sleep after', c.sleepMinutes === null ? '?' : c.sleepMinutes === 0 ? 'never' : `${c.sleepMinutes} min`)
  row(dl, 'Screen off after', c.screenMinutes === null ? '?' : c.screenMinutes === 0 ? 'never' : `${c.screenMinutes} min`)
  row(dl, 'Power mode', c.overlay ?? '?')
  row(dl, 'NVIDIA card', c.gpu)
  row(dl, 'Battery', c.battery ? `${c.battery.percent}%, ${c.battery.pluggedIn ? 'plugged in' : 'on battery'}` : 'no battery found')
  aUntil = s.until
  aGpu = c.gpu
  $('agpustate').textContent = c.gpu === 'none' ? 'No NVIDIA card found on this laptop.' : `The card is ${c.gpu} right now.`
  $('agpubtn').textContent = c.gpu === 'on' ? 'Turn it off' : 'Turn it on'
  $('agpubtn').disabled = c.gpu === 'none'
  $('abanner').hidden = !s.active
  if (s.active) {
    $('aleft').textContent = aLeft()
    paintSteps(s.steps)
  } else if (!$('asteps').children.length) paintSteps([])
  $('aon').textContent = s.active ? 'Restart the timer' : 'Turn on Away mode'
  $('aoff').disabled = !s.active
}

function lockA(on) {
  for (const id of ['aon', 'aoff', 'ahours', 'ascreen', 'agpuoff', 'agpubtn']) $(id).disabled = on
  $('bootbtn').disabled = on || !bootCanClick
  $('bootdefbtn').disabled = on
  $('bootlinbtn').disabled = on
}

async function aLoad() {
  try {
    paintAway(await api('/api/away/state'))
  } catch (err) {
    aSay(err.message, true)
  }
}

async function aStart() {
  lockA(true)
  aSay('Setting everything up...')
  try {
    const r = await api('/api/away/start', { hours: Number($('ahours').value), screen: Number($('ascreen').value), gpuOff: $('agpuoff').checked })
    paintSteps(r.steps)
    const bad = r.steps.filter((s) => !s.ok).length
    aSay(bad ? `Away mode is on, but ${bad} thing${bad === 1 ? '' : 's'} could not be changed (see below).` : 'Away mode is on.', bad > 0)
  } catch (err) {
    aSay(err.message, true)
  }
  lockA(false)
  await aLoad()
}

async function aStop() {
  lockA(true)
  aSay('Putting everything back...')
  try {
    const r = await api('/api/away/stop')
    paintSteps(r.steps)
    const bad = r.steps.filter((s) => !s.ok).length
    aSay(r.message || (bad ? `Back home, but ${bad} thing${bad === 1 ? '' : 's'} could not be restored (see below).` : 'Back home. Everything is as it was.'), bad > 0)
  } catch (err) {
    aSay(err.message, true)
  }
  lockA(false)
  await aLoad()
}

async function aGpuToggle() {
  lockA(true)
  aSay(aGpu === 'on' ? 'Turning the NVIDIA card off...' : 'Turning the NVIDIA card on...')
  try {
    const r = await api('/api/away/gpu', { on: aGpu !== 'on' })
    aSay(r.message || (r.ok ? 'Done.' : 'It did not change.'), !r.ok)
  } catch (err) {
    aSay(err.message, true)
  }
  lockA(false)
  await aLoad()
}

// ---- Boot menu (rEFInd): the phone only says on or off; the laptop checks Secure Boot and starts a locked task ----
let bootOn = false
let bootCanClick = false

function paintBoot(s) {
  const btn = $('bootbtn')
  const text = $('bootstate')
  bootCanClick = false
  if (!s.supported) {
    text.textContent = 'Only on the Windows laptop.'
    btn.textContent = 'Not available'
  } else if (!s.ready) {
    text.textContent = s.message || 'Not set up yet.'
    btn.textContent = 'Not set up'
  } else if (s.error) {
    text.textContent = s.error
    btn.textContent = 'Check again'
    bootCanClick = true
  } else if (s.entries === 0) {
    text.textContent = 'rEFInd is not installed on this laptop (no rEFInd boot entry found).'
    btn.textContent = 'Nothing to turn on'
  } else {
    bootOn = s.on === true
    const sb = s.secureBoot === 'off' ? 'Secure Boot is off.' : s.secureBoot === 'on' ? 'Secure Boot is ON: rEFInd cannot start until you turn it off in the BIOS.' : 'Could not tell if Secure Boot is on.'
    text.textContent = `${bootOn ? 'The rEFInd menu is ON: it shows first when the laptop starts.' : 'The rEFInd menu is OFF: Windows starts straight away.'} ${sb}`
    btn.textContent = bootOn ? 'Turn the boot menu off' : 'Turn the boot menu on'
    bootCanClick = bootOn || s.secureBoot === 'off'
  }
  btn.disabled = !bootCanClick
  const canDefault = Boolean(s.supported && s.ready)
  $('bootdefbtn').disabled = !canDefault
  $('bootlinbtn').disabled = !canDefault
}

async function bootLoad() {
  try {
    paintBoot(await api('/api/boot/state'))
  } catch (err) {
    paintBoot({ supported: true, ready: true, error: err.message })
  }
}

function bootSay(msg, bad = false) {
  const el = $('bootstate')
  el.textContent = msg
  el.className = bad ? 'hint small-hint bad' : 'hint small-hint'
}

async function bootToggle() {
  lockA(true)
  bootSay(bootOn ? 'Turning the boot menu off...' : 'Turning the boot menu on...')
  try {
    const r = await api('/api/boot/set', { on: !bootOn })
    bootSay(r.message || (r.ok ? 'Done.' : 'It did not change.'), r.ok === false)
  } catch (err) {
    bootSay(err.message, true)
  }
  lockA(false)
  await bootLoad()
}

async function bootDefault(os = 'windows') {
  lockA(true)
  bootSay(os === 'linux' ? 'Setting Bazzite as the default boot choice...' : 'Setting Windows as the default boot choice...')
  try {
    const r = await api('/api/boot/default', { os })
    bootSay(r.message || (r.ok ? 'Done.' : 'It did not change.'), r.ok === false)
  } catch (err) {
    bootSay(err.message, true)
  }
  lockA(false)
}

$('bootbtn').addEventListener('click', bootToggle)
$('bootdefbtn').addEventListener('click', () => bootDefault('windows'))
$('bootlinbtn').addEventListener('click', () => bootDefault('linux'))
$('agpubtn').addEventListener('click', aGpuToggle)
$('aon').addEventListener('click', aStart)
$('aoff').addEventListener('click', aStop)
registerTab('boot', bootLoad)
registerTab('away', () => {
  aLoad()
  clearInterval(aTimer)
  aTimer = setInterval(() => {
    if (!$('abanner').hidden) $('aleft').textContent = aLeft()
  }, 30000)
})
