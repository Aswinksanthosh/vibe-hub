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
  // sddm is also "active" when the login screen started a desktop, so go by what is really on screen.
  $('hgstate').textContent = s.desktop?.active ? 'The desktop is running on the laptop screen.' : s.active && s.session === 'desktop' ? 'A desktop is open, started by the login screen (Steam big screen may be hidden behind it).' : s.active ? 'Gaming Mode is running (it shows on the TV).' : `Gaming Mode is stopped (${s.state}).`
  $('hgautorow').hidden = !oneTap
  $('hgauto').checked = !!s.auto?.on
  $('hgautonote').textContent = !oneTap ? '' : s.auto?.note ? s.auto.note : s.auto?.on ? 'On: checks every 10 seconds. At most 2 switches per start, and it stops itself after a problem.' : 'Off. Needs the one-tap desktop (run the setup script once).'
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

$('hgauto').addEventListener('change', async () => {
  const on = $('hgauto').checked
  if (on && !confirm('Switch by itself? When a desktop opens from the login screen, the screen goes black for about 10 seconds and the desktop starts again on the laptop screen. Save your work first. Gaming Mode on the TV stays as it is (it pauses 10 minutes after you start it here).')) {
    $('hgauto').checked = false
    return
  }
  try {
    gPaint(await api('/api/gaming/auto', { on }))
    gSay(on ? 'Automatic switch is on.' : 'Automatic switch is off.')
  } catch (err) {
    gSay(err.message, true)
    loadGaming().catch(() => {})
  }
})
