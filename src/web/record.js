'use strict'
// The Record tab (Bazzite): instant replay. A light shows whether the recorder (linux/replay-service.sh) is running, four buttons save the last 30 s,
// 60 s, 5 min or 10 min as one .mp4, and the last clip's age is shown. Text only via textContent; the phone only sends one of four fixed lengths.
let recTimer = null
let recMsg = null
let recPill = null
let recSecs = 300
let recLen = null
let recArm = null
let recPower = null
let recOn = false

// Calls go through the PC controls' own helper (pc-common.js), so the PC PIN session (if a PIN is set) is sent too.
function recCall(path, body) {
  return window.PCK ? window.PCK.call(path, body) : api('/api/pc' + path.slice(4), body)
}

function recWhy(err) {
  if (err && err.code === 'pin') return 'Your PC has a PIN: open the PC tab once, type the PIN, then come back.'
  return String((err && err.message) || err || 'Something went wrong').slice(0, 160)
}

function recEl(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function recSay(text, bad = false) {
  recMsg.textContent = text
  recMsg.className = bad ? 'hint small-hint bad' : 'hint small-hint'
}

function recPaintPower() {
  if (!recPower) return
  recPower.textContent = recOn ? 'Turn the recorder off' : 'Turn on the recorder'
  recPower.classList.toggle('off', recOn)
}

function recPaintLen() {
  if (!recLen) return
  recLen.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.secs) === recSecs)))
  const big = document.getElementById('recbig')
  if (big) {
    big.disabled = recSecs < 600
    big.title = recSecs < 600 ? 'Switch the memory to 10 min first' : ''
  }
}

function recPaint(r, why) {
  if (r && r.secs) recSecs = r.secs
  recOn = !!(r && r.on)
  recPaintPower()
  recPaintLen()
  recPill.replaceChildren()
  recPill.className = 'recpill' + (r && r.on ? ' on' : '')
  recPill.append(recEl('span', 'recdot'), recEl('span', '', !r ? 'Could not read the recorder state' + (why ? ': ' + why : '') : r.on ? 'Recording: instant replay is on' : 'Instant replay is OFF (not recording)'))
  if (r && r.last) {
    const s = r.last.ageSec
    const ago = s < 90 ? s + ' sec' : s < 5400 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h'
    recPill.append(recEl('small', 'reclast', 'Last clip: ' + ago + ' ago'))
  }
}

async function recPoll() {
  try {
    const j = await recCall('/api/state', {})
    recPaint(j && j.pc && j.pc.replay, j && j.pc && !j.pc.replay ? 'this Hub is too old, tap Update & restart' : '')
  } catch (err) {
    recPaint(null, recWhy(err))
  }
}

async function recSave(action, arg) {
  recSay('Saving…')
  try {
    const j = await recCall('/api/do', { action, arg })
    recSay((j && j.message) || 'Done.')
    recPoll()
  } catch (err) {
    recSay(recWhy(err), true)
  }
}

function recSetLen(b) {
  if (recArm !== b) {
    // two taps: the recorder restarts and its last minutes are lost
    if (recArm) recArm.textContent = recArm.dataset.label
    recArm = b
    b.textContent = 'Tap again to switch'
    setTimeout(() => {
      if (recArm === b) {
        b.textContent = b.dataset.label
        recArm = null
      }
    }, 4000)
    return
  }
  b.textContent = b.dataset.label
  recArm = null
  recSave('replay_length', b.dataset.secs)
}

function recBuild() {
  const box = document.getElementById('recbox')
  recPill = recEl('div', 'recpill')
  recMsg = recEl('p', 'hint small-hint')
  const row = recEl('div', 'recbtns')
  for (const [secs, label] of [['30', '30 sec'], ['60', '60 sec'], ['300', '5 min'], ['600', '10 min']]) {
    const b = recEl('button', 'primary', 'Save last ' + label)
    b.type = 'button'
    b.addEventListener('click', () => recSave('replay_save', secs))
    if (secs === '600') b.id = 'recbig'
    row.append(b)
  }
  const lenHead = recEl('p', 'reckeys', 'Recording memory (how long the replay keeps). Use 10 min only for a boss fight: it needs more RAM. Switching restarts the recorder, so its last minutes are lost.')
  recLen = recEl('div', 'recbtns reclen')
  for (const [secs, label] of [['300', '5 min'], ['600', '10 min']]) {
    const b = recEl('button', '', label)
    b.type = 'button'
    b.dataset.secs = secs
    b.dataset.label = label
    b.setAttribute('aria-pressed', 'false')
    b.addEventListener('click', () => recSetLen(b))
    recLen.append(b)
  }
  const keys = recEl('p', 'reckeys', 'Save from here on the phone. The clip is one .mp4 in Videos/Clips. (Controller keys F5 to F8 did not reach the Hub in Gaming Mode when tested, so they are not the way to save there.)')
  const old = recEl('details', 'fold')
  old.append(recEl('summary', '', "Older way: Steam's own recording"))
  const ob = recEl('button', '', 'Save last 5 minutes from Steam')
  ob.type = 'button'
  ob.addEventListener('click', () => recSave('clip_save'))
  old.append(ob)
  const chk = recEl('details', 'fold')
  chk.append(recEl('summary', '', 'Check the controller shortcut'))
  chk.append(recEl('p', 'reckeys', 'Tap Start, then within 20 seconds press the back buttons on the controller (R5, R4, L5, L4). The result shows here.'))
  const cb = recEl('button', 'primary', 'Start the 20 second check')
  cb.type = 'button'
  const co = recEl('pre', 'sensor-out')
  co.hidden = true
  cb.addEventListener('click', async () => {
    cb.disabled = true
    co.hidden = false
    co.textContent = 'Listening for 20 seconds... press the buttons now.'
    try {
      const j = await recCall('/api/do', { action: 'replay_pad_test' })
      co.textContent = (j && j.message) || '(nothing printed)'
    } catch (err) {
      co.textContent = recWhy(err)
    }
    cb.disabled = false
  })
  chk.append(cb, co)
  recPower = recEl('button', 'primary recpower', 'Turn on the recorder')
  recPower.type = 'button'
  recPower.addEventListener('click', () => recSave('replay_power', recOn ? 'off' : 'on'))
  recPaint(null)
  box.append(recPill, recPower, row, recMsg, lenHead, recLen, keys, chk, old)
}

window.REC = {
  shown() {
    recPoll()
    clearInterval(recTimer)
    recTimer = setInterval(recPoll, 4000)
  },
  hide() {
    clearInterval(recTimer)
    recTimer = null
  },
}
registerTab('record', recBuild)
