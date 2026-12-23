'use strict'
// Gaming > Controls (Bazzite): the laptop's own controls from the phone. Sound, music, power, clipboard, Steam and apps.
// Every button sends ONE fixed action word to the Hub's PC engine (src/pc/linux-actions.mjs); the phone never sends a command. Text only via textContent.
let ctlArm = null // the power button that is waiting for its second tap
let ctlBuilt = false

// Calls go through the PC controls' helper (pc-common.js), so the PC PIN session (if a PIN is set) is sent too.
const ctlCall = (path, body) => (window.PCK ? window.PCK.call(path, body) : api('/api/pc' + path.slice(4), body))

function ctlWhy(err) {
  if (err && err.code === 'pin') return 'Your PC has a PIN. Type it once on the Remote PC page, then come back.'
  return String((err && err.message) || err || 'Something went wrong').slice(0, 200)
}

function ctlEl(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function ctlSay(text, bad = false) {
  const n = $('ctlnote')
  n.textContent = text
  n.className = bad ? 'hint small-hint bad' : 'hint small-hint'
}

async function ctlDo(action, arg) {
  ctlSay('Working...')
  try {
    const r = await ctlCall('/api/do', arg === undefined ? { action } : { action, arg })
    ctlSay((r && r.message) || 'Done.')
    return r
  } catch (err) {
    ctlSay(ctlWhy(err), true)
    return null
  }
}

function ctlBtn(label, onClick) {
  const b = ctlEl('button', '', label)
  b.type = 'button'
  b.addEventListener('click', () => onClick(b))
  return b
}

function ctlCard(title, hint) {
  const c = ctlEl('div', 'card')
  c.append(ctlEl('h2', '', title))
  if (hint) c.append(ctlEl('p', 'hint small-hint', hint))
  $('ctlbox').append(c)
  return c
}

function ctlSeg(buttons) {
  const s = ctlEl('div', 'seg')
  s.append(...buttons)
  return s
}

function ctlDisarm() {
  if (!ctlArm) return
  ctlArm.btn.textContent = ctlArm.label
  clearTimeout(ctlArm.timer)
  ctlArm = null
}

// Restart and shut down: the first tap asks, the second tap (within 4 seconds) does it.
function ctlSure(label, action) {
  return ctlBtn(label, (b) => {
    if (ctlArm && ctlArm.btn === b) {
      ctlDisarm()
      return ctlDo(action)
    }
    ctlDisarm()
    ctlArm = { btn: b, label, timer: setTimeout(ctlDisarm, 4000) }
    b.textContent = 'Tap again to confirm'
  })
}

async function ctlMedia(line) {
  const r = await ctlCall('/api/media', {}).catch(() => null)
  const m = r && r.media
  line.textContent = m ? `${m.playing ? 'Playing' : 'Paused'}: ${m.title}${m.artist ? ' - ' + m.artist : ''}` : 'Nothing is playing.'
}

function ctlBuild(pc) {
  const box = $('ctlbox')
  box.textContent = ''

  // Sound
  const snd = ctlCard('Sound')
  const state = ctlEl('p', '', pc.volume ? `Volume: ${pc.volume.muted ? 'muted' : pc.volume.level + '%'}` : 'Volume is not available.')
  snd.append(state, ctlSeg([ctlBtn('Quieter', () => ctlDo('volume_down')), ctlBtn('Mute', () => ctlDo('mute')), ctlBtn('Louder', () => ctlDo('volume_up'))]))
  if (pc.volume) {
    const slider = ctlEl('input')
    slider.type = 'range'
    slider.min = '0'
    slider.max = '100'
    slider.value = String(pc.volume.level)
    slider.setAttribute('aria-label', 'Volume')
    slider.addEventListener('change', () => ctlDo('volume_set', String(slider.value)))
    snd.append(slider)
  }
  if ((pc.outputs || []).length) {
    const pick = ctlEl('select')
    pick.setAttribute('aria-label', 'Sound output')
    for (const name of pc.outputs) {
      const o = ctlEl('option', '', name)
      o.value = name
      o.selected = name === pc.outputNow
      pick.append(o)
    }
    pick.addEventListener('change', () => ctlDo('audio_set', pick.value))
    snd.append(pick)
  }

  // Music
  const mus = ctlCard('Music and video')
  const now = ctlEl('p', '', 'Nothing is playing.')
  const after = () => setTimeout(() => ctlMedia(now), 900)
  mus.append(now, ctlSeg([ctlBtn('Previous', () => ctlDo('media_prev').then(after)), ctlBtn('Play / pause', () => ctlDo('media_playpause').then(after)), ctlBtn('Next', () => ctlDo('media_next').then(after))]))
  ctlMedia(now)

  // Power
  const pw = ctlCard('Power', 'Sleep, restart and shut down need a one-time setup on the laptop: bash linux/allow-power-control.sh')
  pw.append(
    ctlSeg([ctlBtn('Sleep', () => ctlDo('sleep')), ctlBtn('Lock', () => ctlDo('lock')), ctlBtn('Screen off', () => ctlDo('screen_off'))]),
    ctlSeg([ctlSure('Restart', 'restart'), ctlSure('Shut down', 'shutdown'), ctlBtn('Cancel', () => ctlDo('shutdown_cancel'))]),
  )

  // Clipboard
  const clip = ctlCard('Clipboard', 'Needs the KDE desktop. It does not work in Gaming Mode (Gaming Mode has no clipboard).')
  const text = ctlEl('textarea')
  text.rows = 4
  text.maxLength = 2000
  text.placeholder = 'Type or paste here, or get the laptop clipboard.'
  text.setAttribute('aria-label', 'Clipboard text')
  clip.append(
    text,
    ctlSeg([
      ctlBtn('Send to laptop', async () => {
        if (!text.value) return ctlSay('There is nothing to send.', true)
        ctlSay('Working...')
        try {
          ctlSay((await ctlCall('/api/clipboard', { text: text.value })).message || 'Done.')
        } catch (err) {
          ctlSay(ctlWhy(err), true)
        }
      }),
      ctlBtn('Get laptop clipboard', async () => {
        ctlSay('Working...')
        try {
          const r = await ctlCall('/api/clipboard', {})
          text.value = r.text || ''
          ctlSay(r.text ? 'Got it. Tap Copy on this phone.' : 'The laptop clipboard is empty.')
        } catch (err) {
          ctlSay(ctlWhy(err), true)
        }
      }),
    ]),
    ctlSeg([
      ctlBtn('Copy on this phone', async () => {
        if (!text.value) return ctlSay('There is nothing to copy.', true)
        const ok = window.PCK ? await window.PCK.copyText(text.value) : false
        ctlSay(ok ? 'Copied on this phone.' : 'Could not copy. Hold the text and copy it by hand.', !ok)
      }),
    ]),
  )

  // Steam
  const st = ctlCard('Steam')
  st.append(ctlSeg([ctlBtn('Open Steam', () => ctlDo('steam_open')), ctlBtn('Big Picture', () => ctlDo('steam_bigpicture')), ctlBtn('Save clip', () => ctlDo('clip_save'))]))

  // Apps
  if ((pc.apps || []).length) {
    const ap = ctlCard('Apps')
    const row = ctlEl('div', 'seg wrap')
    for (const name of pc.apps) row.append(ctlBtn(name, () => ctlDo('app', name)))
    ap.append(row)
  }
}

async function ctlLoad() {
  const box = $('ctlbox')
  if (ctlBuilt) return
  box.textContent = 'Loading...'
  try {
    const s = await ctlCall('/api/state', {})
    if (!s.pc || s.pc.os !== 'linux') {
      box.textContent = 'These controls are for the Bazzite laptop. On Windows, use the Remote PC button at the bottom.'
      return
    }
    ctlBuilt = true
    ctlBuild(s.pc)
  } catch (err) {
    box.textContent = ctlWhy(err)
  }
}

registerTab('controls', ctlLoad)
