'use strict'
// The Record tab (Bazzite): instant replay. A light shows whether the recorder (linux/replay-service.sh) is running, four buttons save the last 30 s,
// 60 s, 5 min or 10 min as one .mp4, and the last clip's age is shown. Text only via textContent; the phone only sends one of four fixed lengths.
let recTimer = null
let recMsg = null
let recPill = null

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

function recPaint(r) {
  recPill.replaceChildren()
  recPill.className = 'recpill' + (r && r.on ? ' on' : '')
  recPill.append(recEl('span', 'recdot'), recEl('span', '', !r ? 'Could not read the recorder state' : r.on ? 'Recording: instant replay is on' : 'Instant replay is OFF (not recording)'))
  if (r && r.last) {
    const s = r.last.ageSec
    const ago = s < 90 ? s + ' sec' : s < 5400 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h'
    recPill.append(recEl('small', 'reclast', 'Last clip: ' + ago + ' ago'))
  }
}

async function recPoll() {
  try {
    const j = await api('/api/pc/state', {})
    recPaint(j.pc && j.pc.replay)
  } catch {
    recPaint(null)
  }
}

async function recSave(action, arg) {
  recSay('Saving…')
  try {
    const j = await api('/api/pc/do', { action, arg })
    recSay(j.message || 'Saved.')
    recPoll()
  } catch (err) {
    recSay(String(err.message || err).slice(0, 200), true)
  }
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
    row.append(b)
  }
  const keys = recEl('p', 'reckeys', 'On the controller: set a button to the key F7 (30 sec), F5 (60 sec), F8 (5 min) or F6 (10 min) in Steam. The clip is one .mp4 in Videos/Clips.')
  const old = recEl('details', 'fold')
  old.append(recEl('summary', '', "Older way: Steam's own recording"))
  const ob = recEl('button', '', 'Save last 5 minutes from Steam')
  ob.type = 'button'
  ob.addEventListener('click', () => recSave('clip_save'))
  old.append(ob)
  recPaint(null)
  box.append(recPill, row, recMsg, keys, old)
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
