'use strict'
// The Remote PC tab on Bazzite: Laptop controls (Windows keeps its own PC page, pc.js): power buttons, volume, media keys, a few apps. Shares `api` and `$` (app.js) as page-wide names.
// The page only sends a word from a fixed list (or an app id the hub itself listed); the hub (src/linuxpc.mjs) maps it to fixed commands.
let lArm = null // the power button that is waiting for its second tap

function lSay(text, bad = false) {
  $('hlnote').textContent = text
  $('hlnote').className = bad ? 'hint small-hint bad' : 'hint small-hint'
}

function lDisarm() {
  if (!lArm) return
  lArm.btn.textContent = lArm.label
  clearTimeout(lArm.timer)
  lArm = null
}

function lPaint(s) {
  $('hlmediabox').hidden = !(s.media && s.media.available)
  const v = s.volume || {}
  $('hlvolbox').hidden = !v.available
  $('hlstate').textContent = v.available ? `Volume: ${v.muted ? 'muted' : `${v.percent}%`}` : ''
  const list = $('hlapps')
  list.textContent = ''
  for (const a of s.apps || []) {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.id = a.id
    b.textContent = a.name // text only
    list.append(b)
  }
  $('hlappsbox').hidden = !(s.apps || []).length
}

// Called by tabs.js when the Remote PC tab opens. The real PC page starts first (on Windows and, now, on Linux too). If it has not come up after a
// few seconds (an old Hub, or the Linux engine failed), the simple Laptop controls card below is shown instead, so the tab is never empty.
let lTimer = null
async function openLpc() {
  clearTimeout(lTimer)
  window.PCUI?.start()
  lTimer = setTimeout(async () => {
    const stuck = document.querySelector('#pc-app .loading') || !document.querySelector('#pc-app .content')
    if (!stuck) return
    const s = await api('/api/lpc/state').catch(() => null)
    if (!s || !s.supported) return
    $('hlpc').hidden = false
    $('pc-root').hidden = true
    lPaint(s)
  }, 7000)
}
window.LPC = { open: openLpc }

async function lCall(path, body) {
  lSay('Working...')
  try {
    const r = await api(path, body)
    if (r.volume) {
      $('hlstate').textContent = r.volume.available ? `Volume: ${r.volume.muted ? 'muted' : `${r.volume.percent}%`}` : ''
    }
    lSay(r.message || 'Done.')
  } catch (err) {
    lSay(err.message, true)
  }
}

for (const b of $('hlpower').querySelectorAll('button')) {
  b.addEventListener('click', () => {
    const action = b.dataset.action
    if (action === 'sleep') return lCall('/api/lpc/power', { action })
    if (lArm && lArm.btn === b) {
      lDisarm()
      return lCall('/api/lpc/power', { action })
    }
    lDisarm()
    lArm = { btn: b, label: b.textContent, timer: setTimeout(lDisarm, 4000) }
    b.textContent = 'Tap again to confirm'
  })
}
for (const b of $('hlvol').querySelectorAll('button')) b.addEventListener('click', () => lCall('/api/lpc/volume', { action: b.dataset.action }))
for (const b of $('hlmedia').querySelectorAll('button')) b.addEventListener('click', () => lCall('/api/lpc/media', { action: b.dataset.action }))
$('hlapps').addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (b && b.dataset.id) lCall('/api/lpc/app', { id: b.dataset.id })
})
