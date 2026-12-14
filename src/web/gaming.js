'use strict'
// Settings > Bazzite: Gaming Mode. Shown only on Linux with an sddm login screen. Shares `api` and `$` (app.js) as page-wide names.
function gSay(text, bad = false) {
  $('hgnote').textContent = text
  $('hgnote').className = bad ? 'hint small-hint bad' : 'hint small-hint'
}

function gPaint(s) {
  $('hgstate').textContent = s.active ? 'Gaming Mode is running (it shows on the TV).' : `Gaming Mode is stopped (${s.state}).`
  $('hgstop').disabled = !s.active
  $('hgstart').disabled = !!s.active
}

async function loadGaming() {
  const s = await api('/api/gaming/state').catch(() => null)
  $('hgame').hidden = !s || !s.supported
  if (s?.supported) gPaint(s)
}

async function gChange(verb) {
  const question =
    verb === 'stop'
      ? 'Stop Gaming Mode? The Steam big screen closes. Then start the desktop on the laptop (Ctrl+Alt+F3, log in, dbus-run-session startplasma-wayland).'
      : 'Start Gaming Mode? It takes over the screen (the TV when it is plugged in).'
  if (!confirm(question)) return
  $('hgstop').disabled = true
  $('hgstart').disabled = true
  gSay('Working...')
  try {
    const r = await api(`/api/gaming/${verb}`)
    gPaint(r)
    gSay(r.message || 'Done.')
  } catch (err) {
    gSay(err.message, true)
    loadGaming().catch(() => {})
  }
}

$('hgstop').addEventListener('click', () => gChange('stop'))
$('hgstart').addEventListener('click', () => gChange('start'))
