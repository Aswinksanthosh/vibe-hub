'use strict'
// Settings > Bazzite: Gaming Mode. Shown only on Linux with an sddm login screen. Shares `api` and `$` (app.js) as page-wide names.
// With the one-tap desktop set up (vibehub-desktop.service) two buttons switch between the laptop screen and the TV; without it, the plain stop / start pair shows.
function gSay(text, bad = false) {
  $('hgnote').textContent = text
  $('hgnote').className = bad ? 'hint small-hint bad' : 'hint small-hint'
}

function gPaint(s) {
  const oneTap = !!s.desktop?.installed
  $('hglaptop').hidden = !oneTap
  $('hgtv').hidden = !oneTap
  $('hgstop').hidden = oneTap
  $('hgstart').hidden = oneTap
  $('hgstate').textContent = s.desktop?.active ? 'The desktop is running on the laptop screen.' : s.active ? 'Gaming Mode is running (it shows on the TV).' : `Gaming Mode is stopped (${s.state}).`
  $('hglaptop').disabled = !!s.desktop?.active
  $('hgtv').disabled = !!s.active
  $('hgstop').disabled = !s.active
  $('hgstart').disabled = !!s.active
}

async function loadGaming() {
  const s = await api('/api/gaming/state').catch(() => null)
  $('hgame').hidden = !s || !s.supported
  if (s?.supported) gPaint(s)
}

const G_ASK = {
  stop: 'Stop Gaming Mode? The Steam big screen closes. Then start the desktop on the laptop (Ctrl+Alt+F3, log in, dbus-run-session startplasma-wayland).',
  start: 'Start Gaming Mode? It takes over the screen (the TV when it is plugged in).',
  laptop: 'Switch to the laptop screen? Gaming Mode closes and the desktop starts on the laptop screen (about 10 seconds). If the desktop does not start, Gaming Mode comes back by itself.',
  tv: 'Switch back to the TV? The desktop closes (save your work first) and Gaming Mode starts.',
}

async function gChange(verb) {
  if (!confirm(G_ASK[verb])) return
  for (const id of ['hglaptop', 'hgtv', 'hgstop', 'hgstart']) $(id).disabled = true
  gSay('Working... this can take about 10 seconds.')
  try {
    const r = await api(`/api/gaming/${verb}`)
    gPaint(r)
    gSay(r.message || 'Done.')
  } catch (err) {
    gSay(err.message, true)
    loadGaming().catch(() => {})
  }
}

for (const [id, verb] of [['hglaptop', 'laptop'], ['hgtv', 'tv'], ['hgstop', 'stop'], ['hgstart', 'start']]) $(id).addEventListener('click', () => gChange(verb))
