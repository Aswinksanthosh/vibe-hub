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
let recVid = null // the normal-recording button
let recVidOn = false
let recVidStartMs = 0
let recVidLimitText = '2 hours'
let recVidNote = null
let recTimerBox = null
let recTimerText = null
let recTick = null
let recReplayBase = null // seconds the instant replay had been on at the last poll
let recReplayAt = 0
let recClockEl = null
let recSwBox = null
let recSwTime = null
let recSwBtn = null
let recSwReset = null
let swRunning = false
let swStartMs = 0
let swElapsedMs = 0
let recCancel = null // cancel and restart (only while a normal recording runs)
let recCancelArm = false
let recSet = null // the video settings dropdowns, by name
let recSetOn = false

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

function recClock(secs) {
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), x = secs % 60
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0')
}

const REC_CHOICES = {
  res: ['Resolution', [['screen', 'Screen size'], ['1080', '1080p'], ['720', '720p']]],
  fps: ['Frames per second', [['30', '30 fps'], ['60', '60 fps']]],
  limit: ['Length limit', [['1800', '30 minutes'], ['3600', '1 hour'], ['7200', '2 hours'], ['14400', '4 hours']]],
  quality: ['Quality', [['medium', 'Smaller files'], ['high', 'Balanced'], ['very_high', 'Best']]],
  sound: ['Sound', [['game', 'Game sound'], ['none', 'No sound']]],
}

function recLimitText(secs) {
  const c = REC_CHOICES.limit[1].find((x) => x[0] === String(secs))
  return c ? c[1] : '2 hours'
}

function recPaintSettings(v) {
  if (!recSet || !v || !v.settings) return
  for (const k of Object.keys(recSet)) {
    if (document.activeElement !== recSet[k]) recSet[k].value = v.settings[k]
    recSet[k].disabled = recVidOn
  }
}

function recSaveSettings() {
  const v = ['res', 'fps', 'limit', 'quality', 'sound'].map((k) => recSet[k].value).join(',')
  recSave('record_settings', v)
}

function recShowReplay() {
  if (!recClockEl || recReplayBase === null) return
  const t = recReplayBase + Math.floor((Date.now() - recReplayAt) / 1000)
  recClockEl.textContent = 'On for ' + recClock(t) + (t < recSecs ? ' (memory ' + recClock(t) + ' of ' + recClock(recSecs) + ')' : ' (memory full)')
}

function recPaintClocks() {
  recShowReplay()
  if (recTimerBox && recTimerText) {
    recTimerBox.hidden = !recVidOn
    if (recVidOn && recVidStartMs) {
      const secs = Math.max(0, Math.floor((Date.now() - recVidStartMs) / 1000))
      recTimerText.textContent = recClock(secs)
      if (recVidNote) {
        recVidNote.textContent = 'Recording for ' + recClock(secs) + '. It stops by itself after ' + recVidLimitText + '. The instant replay is paused and comes back when you stop.'
      }
    }
  }
  if (recSwBox && recSwTime && recSwBtn && recSwReset) {
    const ms = swElapsedMs + (swRunning ? Date.now() - swStartMs : 0)
    const secs = Math.max(0, Math.floor(ms / 1000))
    recSwTime.textContent = recClock(secs)
    recSwBox.classList.toggle('running', swRunning)
    recSwBtn.textContent = swRunning ? 'Stop' : 'Start'
    recSwBtn.classList.toggle('off', swRunning)
    recSwReset.disabled = !swRunning && ms === 0
  }
}

function recToggleSw() {
  if (swRunning) {
    swElapsedMs += Math.max(0, Date.now() - swStartMs)
    swRunning = false
  } else {
    swStartMs = Date.now()
    swRunning = true
  }
  recPaintClocks()
}

function recResetSw() {
  swRunning = false
  swStartMs = 0
  swElapsedMs = 0
  recPaintClocks()
}

function recPaintVideo(v) {
  if (!recVid) return
  recPaintSettings(v)
  recVidOn = !!(v && v.on)
  if (recVidOn) {
    recVidStartMs = Date.now() - Math.max(0, Number(v.since || 0)) * 1000
    recVidLimitText = recLimitText(v.settings && v.settings.limit)
  } else {
    recVidStartMs = 0
  }
  if (recCancel) {
    recCancel.hidden = !recVidOn
    if (!recVidOn) recCancelArm = false
  }
  recVid.textContent = recVidOn ? 'Stop and save the recording' : 'Start a normal recording'
  recVid.classList.toggle('off', recVidOn)
  if (!recVidOn) {
    recVidNote.textContent = 'For videos longer than 10 minutes: one .mp4 in Videos/Clips, with the video settings below. The instant replay pauses while it records.'
  }
  recPaintClocks()
  if (recPower) recPower.disabled = recVidOn
  document.querySelectorAll('.recbtns:not(.reclen) button').forEach((b) => { b.disabled = recVidOn || (b.id === 'recbig' && recSecs < 600) })
}

function recPaint(r, why, video) {
  recPaintVideo(video)
  if (r && r.secs) recSecs = r.secs
  recOn = !!(r && r.on)
  recPaintPower()
  recPaintLen()
  recPill.replaceChildren()
  recPill.className = 'recpill' + ((r && r.on) || recVidOn ? ' on' : '')
  recPill.append(recEl('span', 'recdot'), recEl('span', '', !r ? 'Could not read the recorder state' + (why ? ': ' + why : '') : recVidOn ? 'Recording a video now' : r.on ? 'Recording: instant replay is on' : 'Instant replay is OFF (not recording)'))
  recClockEl = null
  recReplayBase = r && r.on && !recVidOn && r.since !== undefined ? Number(r.since) || 0 : null
  recReplayAt = Date.now()
  if (recReplayBase !== null) {
    recClockEl = recEl('small', 'recclock', '')
    recPill.append(recClockEl)
    recShowReplay()
  }
  if (r && r.last) {
    const s = r.last.ageSec
    const ago = s < 90 ? s + ' sec' : s < 5400 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h'
    recPill.append(recEl('small', 'reclast', 'Last clip: ' + ago + ' ago'))
  }
}

async function recPoll() {
  try {
    const j = await recCall('/api/state', {})
    recPaint(j && j.pc && j.pc.replay, j && j.pc && !j.pc.replay ? 'this Hub is too old, tap Update & restart' : '', j && j.pc && j.pc.record)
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
  recVid = recEl('button', 'primary recpower', 'Start a normal recording')
  recVid.type = 'button'
  recVidNote = recEl('p', 'hint small-hint', '')
  recVid.addEventListener('click', () => recSave(recVidOn ? 'record_stop' : 'record_start'))
  const vs = recEl('details', 'fold')
  vs.append(recEl('summary', '', 'Video settings (normal recording)'))
  recSet = {}
  for (const [k, [label, opts]] of Object.entries(REC_CHOICES)) {
    const lab = recEl('label', 'reckeys', label)
    const sel = recEl('select')
    sel.setAttribute('aria-label', label)
    for (const [value, text] of opts) {
      const o = recEl('option', '', text)
      o.value = value
      sel.append(o)
    }
    sel.addEventListener('change', recSaveSettings)
    recSet[k] = sel
    lab.append(sel)
    vs.append(lab)
  }
  vs.append(recEl('p', 'hint small-hint', 'Saved in: Videos/Clips (fixed). The settings count for the next recording and are locked while one runs. 60 fps and Best quality make much bigger files.'))
  recTimerBox = recEl('div', 'rectimer')
  recTimerBox.hidden = true
  recTimerBox.setAttribute('role', 'timer')
  recTimerBox.setAttribute('aria-live', 'off')
  recTimerText = recEl('span', 'rectime', '0:00')
  recTimerBox.append(recEl('span', 'recdot'), recEl('span', 'reclabel', 'REC'), recTimerText)
  recSwBox = recEl('section', 'recsw')
  recSwBox.append(recEl('p', 'recsw-head', 'Stopwatch'))
  recSwTime = recEl('div', 'recsw-time', '0:00')
  recSwTime.setAttribute('role', 'timer')
  recSwTime.setAttribute('aria-live', 'off')
  const swRow = recEl('div', 'recsw-btns')
  recSwBtn = recEl('button', 'primary', 'Start')
  recSwBtn.type = 'button'
  recSwBtn.addEventListener('click', recToggleSw)
  recSwReset = recEl('button', '', 'Reset')
  recSwReset.type = 'button'
  recSwReset.addEventListener('click', recResetSw)
  swRow.append(recSwBtn, recSwReset)
  recSwBox.append(recSwTime, swRow)
  recCancel = recEl('button', 'recpower off', 'Cancel and restart')
  recCancel.type = 'button'
  recCancel.hidden = true
  recCancel.addEventListener('click', () => {
    // two taps: it throws away everything recorded so far
    if (!recCancelArm) {
      recCancelArm = true
      recCancel.textContent = 'Tap again: delete this part and restart'
      setTimeout(() => {
        recCancelArm = false
        recCancel.textContent = 'Cancel and restart'
      }, 4000)
      return
    }
    recCancelArm = false
    recCancel.textContent = 'Cancel and restart'
    recSave('record_restart')
  })
  recPower = recEl('button', 'primary recpower', 'Turn on the recorder')
  recPower.type = 'button'
  recPower.addEventListener('click', () => recSave('replay_power', recOn ? 'off' : 'on'))
  recPaint(null)
  box.append(recPill, recTimerBox, recVid, recCancel, recVidNote, vs, recSwBox, recPower, row, recMsg, lenHead, recLen, keys, chk, old)
}

window.REC = {
  shown() {
    recPoll()
    recPaintClocks()
    clearInterval(recTimer)
    clearInterval(recTick)
    recTimer = setInterval(recPoll, 4000)
    recTick = setInterval(recPaintClocks, 1000)
  },
  hide() {
    clearInterval(recTimer)
    clearInterval(recTick)
    recTimer = null
    recTick = null
  },
}
registerTab('record', recBuild)
