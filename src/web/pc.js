'use strict'
// The PC controls (formerly the separate Remote PC page): power, Steam, media and volume, sound output, Bluetooth, apps, clipboard.
// GENERATED ONCE from the Remote PC code (src/pc/web: player, managers, cards, app), then edited by hand: it is ours now.
;(function () {
const { $, call, el, say, icon, section, makePinForm, copyText, reloadWhenBack } = window.PCK
// The pinned player bar: previous, play, next, mute, volume, and what is playing now (read only, from Windows' media controls).

// The player bar: always at the top (it stays on screen while you scroll). Previous, play or pause, next, mute and the volume slider in ONE row.
// A PC that cannot report its volume level keeps three small volume keys instead of the slider.
// -- now playing (read only: what Windows shows in its own media pop-up) -------------------------
const nowState = { media: null, key: '', cover: '', at: 0, busy: false }
function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
function nowPos() {
  const m = nowState.media
  return m ? Math.min(m.end || 0, m.pos + (m.playing ? (Date.now() - nowState.at) / 1000 : 0)) : 0
}
// A song title or artist that is too long for the bar slides to the left (and back, with a short pause at each end) instead of being cut off.
// The text stays in one inner span; the box measures it again whenever the bar changes size (phone turned, bar shown).
function marqueeLine(cls, text) {
  const box = el('div', cls)
  box.append(el('span', 'nowin', text))
  return box
}
const watchedRows = new WeakSet()
// The page redraws this bar every few seconds, which would send a sliding title back to its start. So each line remembers when its slide began
// and a redrawn line starts that far into the same movement (a negative animation-delay).
const slideStart = new Map()
function fitMarquee(row) {
  for (const box of row.querySelectorAll('.nowtitle, .nowartist')) {
    const inner = box.firstChild
    const over = inner.scrollWidth - box.clientWidth
    if (over <= 2) {
      box.classList.remove('scroll')
      continue
    }
    // only (re)start the slide when the distance really changed, so the clock ticking does not send it back to the start
    const shift = -over + 'px'
    if (box.classList.contains('scroll') && box.style.getPropertyValue('--shift') === shift) continue
    const id = box.className.split(' ')[0] + '|' + inner.textContent
    if (!slideStart.has(id)) {
      if (slideStart.size > 6) slideStart.clear()
      slideStart.set(id, performance.now())
    }
    const dur = Math.max(7, over / 22 + 4)
    box.style.setProperty('--shift', shift)
    box.style.setProperty('--dur', dur + 's')
    box.style.setProperty('--delay', -(((performance.now() - slideStart.get(id)) / 1000) % (2 * dur)) + 's')
    box.classList.remove('scroll')
    void box.offsetWidth
    box.classList.add('scroll')
  }
}
function watchMarquee(row) {
  requestAnimationFrame(() => fitMarquee(row))
  if (watchedRows.has(row) || typeof ResizeObserver === 'undefined') return
  watchedRows.add(row)
  new ResizeObserver(() => fitMarquee(row)).observe(row)
}

function drawNow() {
  const row = document.querySelector('.nowrow')
  if (!row) return
  const m = nowState.media
  if (!m) {
    row.hidden = true
    row.dataset.key = ''
    return
  }
  row.hidden = false
  const key = m.title + '|' + m.artist
  if (row.dataset.key !== key) {
    row.dataset.key = key
    row.textContent = ''
    const art = el('div', 'nowart')
    art.append(icon('note'))
    const txt = el('div', 'nowtxt')
    txt.append(marqueeLine('nowtitle', m.title), marqueeLine('nowartist', m.artist))
    const prog = el('div', 'nowprog')
    const meter = el('div', 'nowmeter')
    meter.setAttribute('role', 'progressbar')
    meter.setAttribute('aria-label', 'Song progress')
    meter.append(el('i'))
    prog.append(el('span', 'nowt1', '0:00'), meter, el('span', 'nowt2', '0:00'))
    txt.append(prog)
    row.append(art, txt)
    watchMarquee(row)
  }
  row.classList.toggle('playing', m.playing)
  const art = row.querySelector('.nowart')
  if (nowState.cover && art.dataset.cover !== nowState.cover) {
    art.dataset.cover = nowState.cover
    art.style.backgroundImage = 'url("' + nowState.cover + '")'
    art.textContent = ''
  } else if (!nowState.cover && art.dataset.cover) {
    delete art.dataset.cover
    art.style.backgroundImage = ''
    art.append(icon('note'))
  }
  const pos = nowPos()
  row.querySelector('.nowt1').textContent = fmtTime(pos)
  row.querySelector('.nowt2').textContent = m.end ? fmtTime(m.end) : ''
  const meterEl = row.querySelector('.nowmeter')
  meterEl.setAttribute('aria-valuenow', String(Math.round(m.end ? Math.min(100, (pos / m.end) * 100) : 0)))
  meterEl.setAttribute('aria-valuetext', fmtTime(pos) + (m.end ? ' of ' + fmtTime(m.end) : ''))
  row.querySelector('.nowmeter i').style.width = (m.end ? Math.min(100, (pos / m.end) * 100) : 0) + '%'
}
async function pollNow() {
  if (document.hidden || nowState.busy || !data || !data.pc || !data.pc.control) return
  nowState.busy = true
  try {
    const j = await call('/api/media')
    nowState.media = j && j.media ? j.media : null
    nowState.at = Date.now()
    const key = nowState.media ? nowState.media.title + '|' + nowState.media.artist : ''
    if (key !== nowState.key) {
      nowState.key = key
      if (nowState.cover) URL.revokeObjectURL(nowState.cover)
      nowState.cover = ''
      if (key) {
        try {
          const blob = await call('/api/cover')
          if (blob && nowState.key === key) nowState.cover = URL.createObjectURL(blob)
        } catch (e) {
          // No cover: a note symbol is shown.
        }
      }
    }
  } catch (e) {
    nowState.media = null
  }
  nowState.busy = false
  drawNow()
}
setInterval(pollNow, 4000)
setInterval(drawNow, 1000)
setTimeout(pollNow, 800)

function playerBar(pc) {
  const bar = el('div', 'card player')
  bar.setAttribute('role', 'region')
  bar.setAttribute('aria-label', 'Media and volume')
  const now = el('div', 'nowrow')
  now.hidden = true
  bar.append(now)
  const mk = (name, action, label, cls) => {
    const b = btn(label, () => {
      act(action)
      setTimeout(pollNow, 1000)
    }, false, undefined, 'pbtn' + (cls ? ' ' + cls : ''))
    b.textContent = ''
    b.append(icon(name))
    b.title = label
    b.setAttribute('aria-label', label)
    return b
  }
  bar.append(mk('prev', 'media_prev', 'Previous'), mk('play', 'media_playpause', 'Play or pause', 'go'), mk('next', 'media_next', 'Next'))
  if (pc.volume) {
    const mute = btn(pc.volume.muted ? 'Sound is muted: tap to turn it on' : 'Mute', () => act('mute_set', pc.volume.muted ? 'off' : 'on'), false, undefined, 'pbtn' + (pc.volume.muted ? ' on' : ''))
    mute.textContent = ''
    mute.setAttribute('aria-label', pc.volume.muted ? 'Sound is muted: tap to turn it on' : 'Mute')
    mute.setAttribute('aria-pressed', pc.volume.muted ? 'true' : 'false')
    mute.append(icon(pc.volume.muted ? 'mute' : 'volup'))
    const slider = el('input', 'slider')
    slider.type = 'range'
    slider.min = '0'
    slider.max = '100'
    slider.step = '1'
    slider.value = String(pc.volume.level)
    slider.setAttribute('aria-label', 'Volume')
    const label = el('div', 'vollabel', pc.volume.muted ? 'Muted' : pc.volume.level + '%')
    const fill = () => {
      slider.style.setProperty('--fill', slider.value + '%')
      slider.setAttribute('aria-valuetext', slider.value + ' percent')
    }
    fill()
    slider.addEventListener('pointerdown', () => {
      document.body.dataset.gesture = 'volume'
    })
    const stop = () => {
      if (document.body.dataset.gesture === 'volume') delete document.body.dataset.gesture
    }
    slider.addEventListener('pointerup', stop)
    slider.addEventListener('pointercancel', stop)
    slider.addEventListener('input', () => {
      label.textContent = slider.value + '%'
      fill()
    })
    // Sent when the finger lifts (and while dragging, at most every 400 ms; the PC keeps only the newest level), so the PC is not flooded.
    let last = 0
    slider.addEventListener('input', () => {
      const now = Date.now()
      if (now - last < 400) return
      last = now
      call('/api/do', { action: 'volume_set', arg: String(slider.value) }).catch(() => {})
    })
    slider.addEventListener('change', () => {
      act('volume_set', String(slider.value))
      stop()
    })
    bar.append(mute, slider, label)
  } else {
    bar.append(mk('voldown', 'volume_down', 'Volume down'), mk('mute', 'mute', 'Mute'), mk('volup', 'volume_up', 'Volume up'))
  }
  setTimeout(drawNow, 0)
  return bar
}

// The small managers on the main page: apps, games, the clipboard box and the list of open windows.

// Searches the apps this PC has (its Start menu) and adds the one you pick to the Apps list; your own added apps can be removed here too.
const appMgr = { open: false, names: null, custom: null, q: '', busy: false }
let appMgrBox = null
function appManager() {
  appMgrBox = el('div', 'appmgr')
  drawAppManager()
  return appMgrBox
}
async function loadAppManager() {
  appMgr.busy = true
  drawAppManager()
  try {
    appMgr.custom = (await call('/api/settings/apps', { op: 'list' })).apps
    appMgr.names = (await call('/api/settings/startapps')).names
  } catch (err) {
    say(err.message, true)
    appMgr.names = appMgr.names || []
  }
  appMgr.busy = false
  drawAppManager()
}
async function changeApps(body, done) {
  try {
    appMgr.custom = (await call('/api/settings/apps', body)).apps
    say(done)
    lastSig = ''
    refresh()
  } catch (err) {
    say(err.message, true)
  }
  drawAppManager()
}
function drawAppManager() {
  if (!appMgrBox) return
  appMgrBox.textContent = ''
  const toggle = btn(appMgr.open ? 'Hide add or remove' : 'Add or remove apps', () => {
    appMgr.open = !appMgr.open
    if (appMgr.open && !appMgr.names) loadAppManager()
    else drawAppManager()
  }, false, undefined, appMgr.open ? '' : 'go')
  appMgrBox.append(toggle)
  if (!appMgr.open) return
  if (appMgr.busy && !appMgr.names) {
    appMgrBox.append(el('div', 'empty', 'Asking the PC for its apps…'))
    return
  }
  const search = el('input', 'field')
  search.type = 'text'
  search.maxLength = 40
  search.placeholder = 'Search the apps on this PC'
  search.value = appMgr.q
  search.addEventListener('input', () => {
    appMgr.q = search.value
    drawAppResults(results)
  })
  const results = el('div', 'list')
  appMgrBox.append(search, results)
  drawAppResults(results)
  const mine = appMgr.custom || []
  if (mine.length) {
    appMgrBox.append(el('div', 'note', 'Apps you added:'))
    const list = el('div', 'list')
    for (const a of mine) {
      const item = el('div', 'item stack')
      item.append(el('div', 'nm', a.label))
      const acts = el('div', 'acts')
      acts.append(btn('Remove', () => confirmBox('Remove ' + a.label + '?', 'It disappears from the Apps list. The app itself stays on the PC.', 'Remove', () => changeApps({ op: 'remove', label: a.label }, a.label + ' removed.'), true)))
      item.append(acts)
      list.append(item)
    }
    appMgrBox.append(list)
  }
  // Keep typing: the box is the same element, so give it the focus back after a redraw.
  if (appMgr.q) search.focus()
}
function drawAppResults(box) {
  box.textContent = ''
  const q = appMgr.q.trim().toLowerCase()
  const have = new Set((appMgr.custom || []).map((a) => a.label.toLowerCase()))
  const found = (appMgr.names || []).filter((n) => (!q || n.toLowerCase().indexOf(q) >= 0) && !have.has(n.slice(0, 30).toLowerCase())).slice(0, 10)
  for (const n of found) {
    const item = el('div', 'item stack')
    item.append(el('div', 'nm', n))
    const acts = el('div', 'acts')
    acts.append(btn('Add', () => changeApps({ op: 'add', label: n.slice(0, 30), match: n }, n + ' added. It is in the Apps list now.'), false, undefined, 'go'))
    item.append(acts)
    box.append(item)
  }
  if (appMgr.names && !found.length) box.append(el('div', 'empty', q ? 'Nothing matches. Games belong in the Steam list, not here.' : 'No more apps to add.'))
}

// -- add a game Steam's files do not show (by its Steam number) --------------------------------------------------------------
// For a game that is installed but missing from the Steam drop-down (for example a library on a drive Steam does not list). The Steam number
// is in the address of the game's store page: store.steampowered.com/app/578080.
const gameMgr = { open: false, name: '', id: '' }
let gameMgrBox = null
function gameManager(pc) {
  gameMgrBox = el('div', 'gamemgr')
  drawGameManager(pc)
  return gameMgrBox
}
// -- clipboard: paste here, send to the PC; or read the PC's clipboard and copy it on the phone --------
function clipboardBox() {
  const box = el('div', 'clipbox')
  const inbox = el('textarea', 'field cliptext')
  inbox.rows = 3
  inbox.maxLength = 2000
  inbox.placeholder = 'Tap here, then tap Paste (up to 2000 characters)'
  inbox.setAttribute('aria-label', 'Text to send to the PC clipboard')
  const send = btn('Send to PC clipboard', async () => {
    if (!inbox.value) return say('Paste something first.', true)
    send.disabled = true
    try {
      const j = await call('/api/clipboard', { text: inbox.value })
      say(j.message || 'Copied.')
      inbox.value = ''
    } catch (err) {
      say(err.message, true)
    }
    send.disabled = false
  }, false, undefined, 'go')
  const outbox = el('textarea', 'field cliptext')
  outbox.rows = 3
  outbox.readOnly = true
  outbox.placeholder = "The PC's clipboard will show here"
  outbox.setAttribute('aria-label', "Text from the PC's clipboard")
  const get = btn('Get PC clipboard and copy', async () => {
    get.disabled = true
    try {
      const j = await call('/api/clipboard', {})
      outbox.value = j.text || ''
      if (!j.text) say('The PC clipboard has no text.', true)
      else if (await copyText(j.text)) say('Copied on your phone.')
      else {
        // Some phones only allow copying right after a tap. The text is shown and selected: hold it and choose Copy.
        outbox.focus()
        outbox.select()
        say('Got it, but your phone did not allow the automatic copy. Hold the selected text and choose Copy.', true)
      }
    } catch (err) {
      say(err.message, true)
    }
    get.disabled = false
  })
  const r1 = el('div', 'row')
  r1.append(send)
  const r2 = el('div', 'row')
  r2.append(get)
  box.append(el('div', 'note', 'Phone to PC'), inbox, r1, el('div', 'note', 'PC to phone'), outbox, r2)
  return box
}

// -- commands: type or paste a command, run it on this PC and copy the result on the phone. Same engine and rules as the Console tab
// (runs as you, never as administrator; the PC says so itself when the console is switched off). The text is sent as one argument. --
// The PC tab draws itself again now and then (state changes). The command box keeps its job and its text here, so a redraw never
// wipes the output of a running or finished command.
const cmdMem = { job: null, text: '', status: '', out: null, status_el: null }

function commandBox() {
  const box = el('div', 'clipbox')
  const proj = el('select', 'field')
  proj.setAttribute('aria-label', 'Folder to run in')
  proj.append(new Option('Projects folder', ''))
  api('/api/projects', { fetch: false }).then((d) => { for (const p of d.projects || []) proj.append(new Option(p.name, p.name)) }).catch(() => {})
  const cmd = el('textarea', 'field cliptext')
  cmd.rows = 2
  cmd.maxLength = 2000
  cmd.spellcheck = false
  cmd.autocapitalize = 'off'
  cmd.placeholder = 'Type or paste a command, e.g. git status'
  cmd.setAttribute('aria-label', 'Command to run on this PC')
  const out = el('pre', 'sensor-out')
  out.hidden = true
  const status = el('div', 'note', '')
  let job = cmdMem.job
  let timer = 0
  cmdMem.out = out
  cmdMem.status_el = status
  const setStatus = (t) => {
    cmdMem.status = t
    if (cmdMem.status_el) cmdMem.status_el.textContent = t
  }
  const show = (text, replace) => {
    cmdMem.text = replace ? text : (cmdMem.text + text).slice(-100000)
    const o = cmdMem.out
    if (!o) return
    o.hidden = false
    o.textContent = cmdMem.text
    o.scrollTop = o.scrollHeight
  }
  const poll = async () => {
    if (!job || !box.isConnected) return // a redrawn box (a newer one) carries on with the same job
    if (cmdMem.job !== job) {
      // the job already ended in another copy of this box
      job = null
      run.disabled = false
      stop.disabled = true
      return
    }
    try {
      const from = job.from
      const j = await api('/api/shell/job', { id: job.id, from })
      if (job.from !== from) {
        timer = setTimeout(poll, 300) // another copy of the box took this part; look again soon
        return
      }
      job.from = j.next
      if (j.text) show(j.text, false)
      if (j.status === 'running') {
        setStatus('Running… ' + j.seconds + 's')
        timer = setTimeout(poll, 1000)
        return
      }
      setStatus(j.status === 'stopped' ? 'Stopped.' : j.status === 'error' ? 'Could not run.' : 'Finished (exit code ' + j.code + ') in ' + j.seconds + 's.')
      job = null
      cmdMem.job = null
      run.disabled = false
      stop.disabled = true
      if (auto.checked && cmdMem.text) {
        if (await copyText(cmdMem.text)) say('Result copied on your phone.')
        else say('Your phone did not allow the automatic copy. Tap Copy result.', true)
      }
    } catch (err) {
      setStatus(err.message + ' (retrying)')
      timer = setTimeout(poll, 3000)
    }
  }
  const run = btn('Run', async () => {
    const command = cmd.value.trim()
    if (!command) return say('Type a command first.', true)
    run.disabled = true
    setStatus('Starting…')
    try {
      const r = await api('/api/shell/start', { command, project: proj.value })
      job = { id: r.id, from: 0 }
      cmdMem.job = job
      stop.disabled = false
      show('$ ' + command + '\n', true)
      poll()
    } catch (err) {
      run.disabled = false
      setStatus('')
      say(err.message, true)
    }
  }, false, undefined, 'go')
  const stop = btn('Stop', async () => {
    if (!job) return
    try {
      await api('/api/shell/kill', { id: job.id })
    } catch (err) {
      say(err.message, true)
    }
  })
  stop.disabled = true
  const autoLabel = el('label', 'autocopy')
  const auto = el('input')
  auto.type = 'checkbox'
  try {
    auto.checked = localStorage.getItem('cmd-auto') === '1'
  } catch {
    auto.checked = false
  }
  auto.addEventListener('change', () => {
    try {
      localStorage.setItem('cmd-auto', auto.checked ? '1' : '0')
    } catch {
      // just not remembered
    }
  })
  autoLabel.append(auto, el('span', '', 'Copy the result for Claude by itself when a command ends'))
  const copy = btn('Copy result', async () => {
    if (!cmdMem.text) return say('Nothing to copy yet.', true)
    if (await copyText(cmdMem.text)) say('Copied on your phone.')
    else {
      out.hidden = false
      say('Your phone did not allow the copy. Select the result and choose Copy.', true)
    }
  })
  box.append(el('div', 'note', 'Run a command on this PC'), proj, cmd, rowOf(run, stop, copy), autoLabel, status, out)
  // what the earlier box already showed (a redraw), or, after a page reload, the newest finished command from the Hub's memory
  if (cmdMem.text) {
    out.hidden = false
    out.textContent = cmdMem.text
    status.textContent = cmdMem.status
  } else {
    api('/api/shell/list', {}).then(async (d) => {
      const last = (d.jobs || [])[0]
      if (!last || last.status === 'running' || cmdMem.text || cmdMem.job) return
      const j = await api('/api/shell/job', { id: last.id, from: 0 })
      cmdMem.text = '$ ' + last.command + '\n' + (j.text || '(no output)')
      if (cmdMem.out) {
        cmdMem.out.hidden = false
        cmdMem.out.textContent = cmdMem.text
      }
      setStatus('Earlier output (exit code ' + j.code + ').')
    }).catch(() => {})
  }
  if (job) {
    run.disabled = true
    stop.disabled = false
    setTimeout(poll, 100)
  }
  return box
}

async function changeGames(action, arg) {
  await act(action, arg)
  lastSig = ''
  refresh()
}
function drawGameManager(pc) {
  if (!gameMgrBox) return
  gameMgrBox.textContent = ''
  gameMgrBox.append(btn(gameMgr.open ? 'Hide add a game' : 'Game missing? Add it', () => {
    gameMgr.open = !gameMgr.open
    drawGameManager(pc)
  }, false, undefined, gameMgr.open ? '' : 'go'))
  if (!gameMgr.open) return
  gameMgrBox.append(el('div', 'note', 'Steam shows the game as installed but it is not in the list? Add it by its Steam number (in the web address of its store page: store.steampowered.com/app/578080).'))
  gameMgrBox.append(btn('Add PUBG (578080)', () => changeGames('game_add', '578080|PUBG: BATTLEGROUNDS'), false, undefined, 'go'))
  const name = el('input', 'field')
  name.type = 'text'
  name.maxLength = 80
  name.placeholder = 'Name of the game'
  name.value = gameMgr.name
  name.addEventListener('input', () => {
    gameMgr.name = name.value
  })
  const id = el('input', 'field')
  id.type = 'text'
  id.inputMode = 'numeric'
  id.maxLength = 10
  id.placeholder = 'Steam number, for example 578080'
  id.value = gameMgr.id
  id.addEventListener('input', () => {
    gameMgr.id = id.value.replace(/\D/g, '')
    id.value = gameMgr.id
  })
  gameMgrBox.append(name, id, btn('Add this game', async () => {
    await changeGames('game_add', gameMgr.id + '|' + gameMgr.name)
    gameMgr.name = ''
    gameMgr.id = ''
    drawGameManager(pc)
  }))
  const mine = (pc && pc.customGames) || []
  if (mine.length) {
    gameMgrBox.append(el('div', 'note', 'Games you added:'))
    const list = el('div', 'list')
    for (const g of mine) {
      const item = el('div', 'item stack')
      const nm = el('div', 'nm', g.name)
      nm.append(el('small', '', 'Steam number ' + g.appid))
      item.append(nm)
      const acts = el('div', 'acts')
      acts.append(btn('Remove', () => confirmBox('Remove ' + g.name + '?', 'It disappears from the game list. The game itself stays installed.', 'Remove', () => changeGames('game_remove', g.name), true)))
      item.append(acts)
      list.append(item)
    }
    gameMgrBox.append(list)
  }
}

// -- the Windows list: what is open on the PC, switch to it or close it ------------------------------------------------
// Loaded only when the drop-down is opened (asking Windows takes a moment), kept here so a redraw of the page does not lose it.
const winState = { list: null, loading: false, error: '' }
let winBox = null
async function loadWindows() {
  if (winState.loading) return
  winState.loading = true
  winState.error = ''
  drawWindows()
  try {
    winState.list = (await call('/api/windows')).windows
  } catch (err) {
    winState.error = err.message
  }
  winState.loading = false
  drawWindows()
}
function drawWindows() {
  if (!winBox) return // drawn even before it is on the page, so a redraw of the page keeps the list
  winBox.textContent = ''
  const bar = el('div', 'winbar')
  const refresh = btn(winState.loading ? 'Looking…' : 'Refresh', () => loadWindows(), winState.loading, undefined, winState.loading ? 'busy' : '')
  bar.append(refresh, btn('Show desktop', () => act('desktop_toggle')))
  winBox.append(bar)
  if (winState.error) winBox.append(el('div', 'empty', winState.error))
  else if (!winState.list) winBox.append(el('div', 'empty', winState.loading ? 'Asking the PC…' : 'Press Refresh to see the open windows.'))
  else if (!winState.list.length) winBox.append(el('div', 'empty', 'No windows are open.'))
  const list = el('div', 'list')
  for (const w of winState.list || []) {
    const item = el('div', 'item stack')
    const nm = el('div', 'nm', w.title)
    nm.append(el('small', '', (w.name || 'app') + (w.minimized ? ' · minimized' : '')))
    item.append(nm)
    const acts = el('div', 'acts')
    acts.append(
      btn('Switch', async () => {
        await act('window_focus', w.id)
      }, false, undefined, 'go'),
      btn('Close', () => confirmBox('Close this window?', '"' + w.title + '" is asked to close. If it has unsaved work it may ask you first. If it is the window that runs this remote, the remote stops.', 'Close', async () => {
        await act('window_close', w.id)
        setTimeout(loadWindows, 1200)
      }, true)),
    )
    item.append(acts)
    list.append(item)
  }
  winBox.append(list)
}

// The cards of the main page, one function each (render() in app.js only puts them in order).

// A star that marks a Bluetooth device or a sound output as a favourite (kept on the PC, so every phone sees it).
function starBtn(kind, name, isFav) {
  const b = el('button', 'star' + (isFav ? ' on' : ''))
  b.type = 'button'
  b.title = isFav ? 'Remove from favourites' : 'Add to favourites'
  b.setAttribute('aria-label', b.title + ': ' + name)
  b.setAttribute('aria-pressed', isFav ? 'true' : 'false')
  b.append(icon('star'))
  b.addEventListener('click', async (e) => {
    e.stopPropagation()
    await act('favorite_set', kind + '|' + (isFav ? '0' : '1') + '|' + name)
    lastSig = ''
    refresh()
  })
  return b
}

// Favourites: starred Bluetooth devices and sound outputs, one tap each, shown without opening the drop-downs.
// A Bluetooth favourite connects (or disconnects when it is connected); an output favourite switches the sound to it.

// The favourite devices sit right above the drop-down they belong to: Bluetooth favourites above the Bluetooth list, favourite sound outputs above Sound output.
function favChips(kind, pc) {
  const fav = (pc.favorites || {})[kind] || []
  const chips = []
  if (kind === 'bt') {
    const heads = pc.headphones || []
    const on = pc.btConnected || []
    for (const name of fav) {
      if (!heads.includes(name)) continue
      const isOn = on.includes(name)
      const c = btn(name, () => act(isOn ? 'bt_disconnect' : 'bt_connect', name), false, undefined, 'chip' + (isOn ? ' on' : ''))
      c.textContent = ''
      c.title = isOn ? 'Connected: tap to disconnect' : 'Tap to connect'
      const pct = (pc.btBattery || {})[name]
      c.append(icon('bluetooth'), el('span', 'chip-t', name), el('small', '', isOn ? 'connected' + (pct ? ' · ' + pct + '%' : '') : 'connect'))
      chips.push(c)
    }
  } else {
    const outs = pc.outputs || []
    for (const name of fav) {
      if (!outs.includes(name)) continue
      const isOn = picked.out === name
      const c = btn(name, () => {
        picked.out = name
        act('audio_set', name)
      }, false, undefined, 'chip' + (isOn ? ' on' : ''))
      c.textContent = ''
      c.title = 'Play the sound here'
      c.append(icon('speaker'), el('span', 'chip-t', name), el('small', '', isOn ? 'playing here' : 'play here'))
      chips.push(c)
    }
  }
  if (!chips.length) return null
  const row = el('div', 'chips favrow')
  row.setAttribute('aria-label', kind === 'bt' ? 'Favourite Bluetooth devices' : 'Favourite sound outputs')
  row.append(...chips)
  return row
}

function topBar(pc, helper, sh, run) {
// -- top: name, status, power menu ----------------------------------------------------
const top = el('div', 'top on')
const txt = el('div', 'txt')
// the laptop's name is the heading of the whole page (above the top menu), so it is not repeated here
const chip = el('div', 'chip')
chip.append(el('span', 'dot'), el('span', '', helper ? 'helper (starts other PCs)' : 'online'))
txt.append(chip)
// The laptop's own battery (nothing on a PC that has none).
const bits = [pc.model, data.version ? 'version ' + data.version : ''].filter(Boolean).join('  ·  ')
if (bits) txt.append(el('div', 'model', bits))
top.append(txt)
const gear = el('button', 'b pwr')
gear.type = 'button'
gear.title = 'Settings'
gear.setAttribute('aria-label', 'Settings')
gear.append(icon('gear'))
gear.addEventListener('click', () => {
  if (window.showTab) showTab('settings')
  const fold = document.getElementById('hpc')
  if (fold) {
    fold.open = true
    fold.scrollIntoView({ block: 'start' })
  }
})
top.append(gear)
if (!helper) {
  const pwr = el('button', 'b pwr')
  pwr.type = 'button'
  pwr.title = 'Power: hold and slide, or tap'
  pwr.setAttribute('aria-label', 'Power menu')
  pwr.append(icon('power'))
  slideMenu(pwr, () => [
    { label: 'Lock', run: run('lock') },
    { label: 'Screen off', run: run('screen_off') },
    { label: 'Cancel turn off', hint: 'stops a waiting turn off or restart', run: run('shutdown_cancel') },
    { label: 'Sleep', hint: 'unreachable until woken', run: () => confirmBox('Sleep the PC?', 'A sleeping PC cannot be reached from the phone until you wake it.', 'Sleep', run('sleep')) },
    { label: 'Restart', hint: 'comes back by itself', run: () => confirmBox('Restart the PC?', 'It restarts in 10 seconds and comes back by itself.', 'Restart', run('restart'), true) },
    { label: 'Turn off', hint: 'stays off until started', danger: true, run: () => confirmBox('Turn off the PC?', 'It turns off in 15 seconds and stays off until you start it again.', 'Turn off', run('shutdown'), true) },
  ])
  top.append(pwr)
}
sh.top.replaceChildren(top)
}

function steamCard(pc, run) {
  const games = pc.games || []
  const st = pc.steam
  if (!(st || games.length)) return null
  if (!games.includes(picked.game)) picked.game = games[0] || ''
  const steam = el('div', 'steam')
  steam.append(section('gamepad', 'Steam'))
  const head = el('div', 'sh')
  const t = el('div', 'txt')
  if (st && st.user) {
    const av = el('div', 'avatar', st.user.charAt(0).toUpperCase())
    head.append(av)
    if (st.avatar) ensureAvatar(av, st.id)
    t.append(el('div', 'who', st.user), el('div', 'unk', 'Steam profile'))
  } else t.append(el('div', 'unk', 'No Steam user found'))
  if (st && st.playing) t.append(el('div', 'now', 'Now playing: ' + st.playing))
  head.append(t)
  steam.append(head)
  const accs = (st && st.accounts) || []
  if (accs.length > 1) {
    const labels = accs.map((a) => a.name + (a.id === st.id ? ' (signed in)' : ''))
    const uniq = labels.map((l, i) => (labels.indexOf(l) === i ? l : l + ' · ' + accs[i].id.slice(-4)))
    steam.append(
      dropdown(uniq, 'Switch Steam account', (v) => {
        const a = accs[uniq.indexOf(v)]
        if (!a || a.id === st.id) return
        confirmBox('Switch Steam account?', 'Steam closes and starts again as ' + a.name + '. A running game closes.', 'Switch', () => act('steam_switch', a.id))
      }, false, true),
    )
  }
  const ban = el('div', 'gbanner')
  const img = el('div', 'gimg')
  const gdd = dropdown(games, picked.game, (v) => {
    picked.game = v
    img.style.backgroundImage = ''
    ensureGameArt(img, v, (pc.gameArt || []).includes(v))
  })
  gdd.classList.add('gdd')
  ban.append(img, gdd)
  ensureGameArt(img, picked.game, (pc.gameArt || []).includes(picked.game))
  steam.append(ban)
  steam.append(rowOf(btn('Start game', () => confirmBox('Start ' + picked.game + '?', 'The game opens on this PC.', 'Start', () => act('steam_game', picked.game)), !games.length, undefined, 'go'), btn('Close game', run('close_game'), false, 'Close the running game?')))
  steam.append(rowOf(btn('Open Steam', () => confirmBox('Open Steam?', 'Steam opens on this PC.', 'Open', run('steam_open'))), btn('Big Picture', () => confirmBox('Open Steam Big Picture?', 'The full-screen Steam opens on this PC.', 'Open', run('steam_bigpicture')))))
  return steam
}

function bluetoothCard(pc) {
  const heads = pc.headphones || []
  const bt = el('div', 'card')
  const btIn = el('div', '')
  if (!heads.length) btIn.append(el('div', 'empty', 'No paired Bluetooth devices found. Pair your earbuds with this PC in Windows first.'))
  else {
    const list = el('div', 'list')
    const on = pc.btConnected || []
    for (const name of heads) {
      const isOn = on.includes(name)
      const item = el('div', 'item stack' + (isOn ? ' connected' : ''))
      const ic = el('div', 'ic')
      ic.append(icon('bluetooth'))
      item.append(starBtn('bt', name, ((pc.favorites || {}).bt || []).includes(name)))
      const nm = el('div', 'nm', name)
      const pct = (pc.btBattery || {})[name]
      nm.append(el('small', 'btstat' + (isOn ? ' on' : ''), (isOn ? 'Connected' : 'Not connected') + (isOn && pct ? ' · battery ' + pct + '%' : '')))
      item.append(ic, nm)
      const acts = el('div', 'acts')
      acts.append(btn('Connect', () => act('bt_connect', name), false, undefined, isOn ? '' : 'go'), btn('Disconnect', () => act('bt_disconnect', name), false, undefined, isOn ? 'go' : ''))
      item.append(acts)
      list.append(item)
    }
    // Clear sound: keeps the earbuds in music quality when a program turns the mic on (the earbuds' own mic is then not used).
    const hf = pc.handsFree
    if (hf && hf.found) {
      const row = el('div', 'hfrow')
      row.append(el('div', 'nm', 'Clear sound' + (hf.cleared ? ': on' : ': off')), btn(hf.cleared ? 'Turn off' : 'Turn on', () => act('handsfree_set', hf.cleared ? 'off' : 'on'), false, undefined, hf.cleared ? '' : 'go'))
      btIn.append(row)
      btIn.append(el('div', 'note', hf.ready ? 'On: no more bad sound when the mic is used. The earbuds own mic stops working. Turn off for calls.' : 'First run Admin-Setup on this PC once (Start menu, asks for administrator rights).'))
      // A way out whatever state the page thinks it is in: turns every Hands-Free device back on (earbuds without sound or that will not connect).
      if (hf.ready) {
        btIn.append(el('div', 'note', 'Earbuds have no sound or will not connect? Restore turns Hands-Free back on, then disconnect and connect the earbuds.'))
        btIn.append(btn('Restore Hands-Free', () => act('handsfree_set', 'off'), false, undefined, 'small'))
      }
    } else {
      // Never silently hidden: say why the switch is not here.
      btIn.append(el('div', 'note', hf ? 'Clear sound: Windows lists no Hands-Free device for your Bluetooth devices, so the switch cannot work here. Open Diagnostics (System card) and send the "Clear sound" line.' : 'Clear sound: could not read from Windows. Open Diagnostics (System card) for the reason.'))
    }
    btIn.append(list)
    btIn.append(el('div', 'note', 'Earbuds must be in range and not busy with another device. Disconnect frees them for your phone.'))
  }
  const favs = favChips('bt', pc)
  if (favs) bt.append(favs)
  bt.append(acc('bt', heads.length ? 'Bluetooth devices (' + ((pc.btConnected || []).length ? (pc.btConnected || []).length + ' connected of ' : '') + heads.length + ')' : 'Bluetooth devices', btIn, 'bluetooth'))
  return bt
}

function soundCard(pc) {
  const outs = pc.outputs || []
  const snd = el('div', 'card')
  const sndIn = el('div', '')
  if (!outs.length) sndIn.append(el('div', 'empty', 'No sound outputs found.'))
  else {
    const list = el('div', 'list')
    for (const name of outs) {
      const o = el('button', 'opt' + (picked.out === name ? ' on' : ''))
      o.type = 'button'
      const ic = el('span', 'ic')
      ic.append(icon(/blue|buds|pods|head/i.test(name) ? 'bluetooth' : 'speaker'))
      o.append(ic, el('span', 'nm', name), el('span', 'tick'))
      const row = el('div', 'optrow')
      o.addEventListener('click', () => {
        picked.out = name
        for (const x of list.querySelectorAll('.opt')) x.classList.toggle('on', x === o)
        act('audio_set', name)
      })
      row.append(o, starBtn('out', name, ((pc.favorites || {}).out || []).includes(name)))
      list.append(row)
    }
    sndIn.append(list)
    sndIn.append(el('div', 'note', 'Bluetooth earbuds appear here once they are connected.'))
  }
  const sndName = picked.out ? (picked.out.length > 26 ? picked.out.slice(0, 25) + '…' : picked.out) : ''
  const favs = favChips('out', pc)
  if (favs) snd.append(favs)
  snd.append(acc('sound', sndName ? 'Sound output: ' + sndName : 'Sound output', sndIn, 'speaker'))
  return snd
}

// Power mode, battery and the two timers are rarely changed, so they are folded (closed at first).
function foldedMode(pc, run) {
  const inner = el('div', 'more')
  inner.append(modeCard(pc, run))
  const card = el('div', 'card')
  card.append(acc('mode', 'Power mode and battery', inner, 'bolt'))
  return card
}

function modeCard(pc, run) {
  const mode = el('div', 'card')
  const linux = pc.os === 'linux'
  mode.append(section('bolt', 'Power', linux ? 'Linux' : 'Windows'))
  const seg = el('div', 'seg')
  for (const [k, label, ic] of [['saver', 'Efficiency', 'leaf'], ['balanced', 'Balanced', 'balance'], ['gaming', 'Performance', 'bolt']]) {
    seg.append(tile(ic, label, run('mode_' + k), { cls: pc.mode === k ? 'on' : '' }))
  }
  // Battery and plug status, right with the power mode.
  if (pc.battery) {
    const b = pc.battery
    const bar = el('div', 'batt' + (b.onBattery ? '' : ' plugged') + (b.percent <= 20 && b.onBattery ? ' low' : ''))
    bar.append(icon(b.onBattery ? 'bat' : 'plug'))
    const meter = el('div', 'meter')
    const fill = el('i')
    fill.style.width = Math.max(0, Math.min(100, b.percent)) + '%'
    meter.append(fill)
    bar.append(el('b', '', b.percent + '%'), meter, el('span', '', b.onBattery ? 'On battery' : 'Plugged in'))
    mode.append(bar)
  }
  mode.append(seg)
  mode.append(el('div', 'note', 'Efficiency for downloads, Performance for games.'))
  // The two Windows timers, always here: when the screen turns off by itself and when the PC goes to sleep by itself.
  if (pc.timers && pc.timerChoices) {
    const label = (m) => (m ? (m >= 60 && m % 60 === 0 ? m / 60 + (m === 60 ? ' hour' : ' hours') : m + (m === 1 ? ' minute' : ' minutes')) : 'Never')
    for (const [kind, title] of [['screen', 'Screen off after'], ['sleep', 'Sleep after']]) {
      const now = pc.timers[kind]
      if (now === null || now === undefined) continue
      const choices = pc.timerChoices[kind]
      const row = el('div', 'timer')
      row.append(el('div', 'timer-t', title))
      row.append(dropdown(choices.map(label), label(now), (v) => act('timer_set', kind + ':' + choices[choices.map(label).indexOf(v)])))
      mode.append(row)
    }
    mode.append(el('div', 'note', linux ? 'This is the KDE sleep timer (desktop mode). A sleeping laptop cannot be reached from the phone.' : 'These are the Windows timers. A sleeping PC cannot be reached from the phone.'))
  }
  // Windows has no outside switch for the charge limit: this opens MyASUS on the laptop. On Linux the limit is set from here.
  if (linux) {
    if (pc.charge) {
      const limit = el('div', 'timer')
      limit.append(el('div', 'timer-t', 'Charge limit'))
      limit.append(dropdown(pc.charge.choices.map((c) => c + '%'), pc.charge.percent + '%', (v) => act('limit_set', String(parseInt(v, 10)))))
      mode.append(limit)
      if (!pc.charge.setup) mode.append(el('div', 'note', 'One-time setup needed: run  bash linux/allow-power-control.sh  on the laptop.'))
    }
  } else {
    const limit = el('div', 'timer')
    limit.append(el('div', 'timer-t', 'Charge limit'))
    limit.append(tile('battery', 'Open MyASUS', run('myasus'), {}))
    mode.append(limit)
  }
  const gpuBox = gpuRow(pc)
  if (gpuBox) mode.append(gpuBox)
  return mode
}

// The NVIDIA GPU switch (only on a PC that has one). Off = the laptop uses its integrated GPU. It is refused unless another working GPU exists.
function gpuRow(pc) {
  const g = pc.gpu
  if (!g || !g.nvidia) return null
  const box = el('div', 'gpubox')
  const row = el('div', 'hfrow')
  const canOff = g.ready && g.otherOk
  const button = g.on
    ? btn('Turn off', () => confirmBox('Turn off the NVIDIA GPU?', 'The laptop uses its integrated GPU instead. Games run slower or may not start, and the screen may blink for a moment.', 'Turn off', () => act('gpu_set', 'off')), !canOff)
    : btn('Turn on', () => act('gpu_set', 'on'), !g.ready, undefined, 'go')
  row.append(el('div', 'nm', 'NVIDIA GPU: ' + (g.on ? 'on' : 'off')), button)
  box.append(row)
  const note = !g.ready
    ? 'First run Admin-Setup on this PC once (Start menu, asks for administrator rights).'
    : g.on && !g.otherOk
      ? 'No other working GPU was found, so it cannot be turned off safely.'
      : g.on
        ? 'Off = the laptop uses its integrated GPU (cooler, slower games). It only turns off while another GPU works.'
        : 'The laptop is using its integrated GPU. Turn on before playing games.'
  box.append(el('div', 'note', note))
  if (g.version) box.append(el('div', 'note' + (g.suspect ? ' warn' : ''), g.suspect ? 'Driver ' + g.version + ' is one of those reported to write a lot to the SSD while idle (not confirmed by NVIDIA). Turning the GPU off stops it.' : 'NVIDIA driver ' + g.version))
  return box
}

function windowsCard() {
  winBox = el('div', 'winbox')
  const winCard = el('div', 'card')
  winCard.append(acc('windows', 'Windows', winBox, 'laptop', () => loadWindows()))
  drawWindows()
  return winCard
}

function appsCard(pc) {
  const apps = pc.apps || []
  const card = el('div', 'card')
  const appsIn = el('div', '')
  const g2 = el('div', 'apps')
  for (const name of apps) {
    const b = btn(name, () => confirmBox('Open ' + name + '?', name + ' opens on this PC.', 'Open', () => act('app', name)), false, undefined, 'tile')
    b.textContent = ''
    b.append(el('div', 'letter', name.charAt(0).toUpperCase()), el('span', '', name))
    g2.append(b)
  }
  if (!apps.length) appsIn.append(el('div', 'empty', pc.os === 'linux' ? 'No apps found yet.' : 'No apps yet. Press "Add or remove apps" below.'))
  appsIn.append(g2)
  if (pc.os !== 'linux') appsIn.append(appManager())
  card.append(acc('apps', apps.length ? 'Apps (' + apps.length + ')' : 'Apps', appsIn, 'grid'))
  return card
}

function buttonsCard(pc) {
  if (!(pc.buttons || []).length) return null
  const card = el('div', 'card')
  card.append(section('terminal', 'My buttons', 'hold to run'))
  const g2 = el('div', 'grid2')
  for (const name of pc.buttons) g2.append(tile('terminal', name, () => act('button', name), { sure: 'Run "' + name + '"?', cls: 'small' }))
  card.append(g2)
  return card
}

function systemCard(pc, helper, run) {
  const sys = el('div', 'card')
  sys.append(section('wrench', 'System'))
  const parts = []
  if (!helper) {
    const g = el('div', 'grid3')
    g.append(tile('pulse', 'Status', run('status'), { cls: 'small' }))
    const dt = tile('wrench', 'Diagnostics', async () => {
      // A spinner and "Checking…" while the PC looks at itself (it takes a few seconds).
      const label = dt.querySelector('span')
      const was = label.textContent
      dt.classList.add('busy')
      dt.disabled = true
      label.textContent = 'Checking…'
      say('Checking this PC…')
      try {
        const j = await call('/api/diagnostics')
        lastReport = j.lines.join('\n')
        say(j.problems ? j.problems + ' thing' + (j.problems === 1 ? '' : 's') + ' to fix. The report is under System.' : 'Everything looks fine. The report is under System.')
      } catch (err) {
        lastReport = null
        say(err.message, true)
      }
      dt.classList.remove('busy')
      dt.disabled = false
      label.textContent = was
      lastSig = ''
      refresh()
    }, { cls: 'small' })
    g.append(dt)
    sys.append(g)
    sys.append(clipboardBox())
    sys.append(commandBox())
    sys.append(gameManager(pc))
    if (lastReport) {
      const box = el('div', 'sensor-out', lastReport)
      sys.append(box, rowOf(
        btn('Copy report', async () => {
          if (await copyText(lastReport)) say('Report copied.')
          else say('Could not copy: touch and hold the text to select it instead.', true)
        }),
        btn('Close report', () => {
          lastReport = null
          lastSig = ''
          refresh()
        }),
      ))
    }
  }
  const others = (data.others || []).filter((o) => o.canWake)
  if (others.length) {
    const list = el('div', 'list')
    for (const o of others) {
      const item = el('div', 'item')
      const ic = el('div', 'ic')
      ic.append(icon('laptop'))
      const nm = el('div', 'nm', o.name)
      nm.append(el('small', '', o.online === true ? 'on' : o.online === false ? 'not answering' : ''))
      item.append(ic, nm)
      const acts = el('div', 'acts')
      if (o.canWake) acts.append(btn('Start', () => act('wake', undefined, { pc: o.key }), false, undefined, 'go'))
      item.append(acts)
      list.append(item)
    }
    parts.push(acc('others', 'Other PCs', list, 'laptop'))
  }
  for (const x of parts) sys.append(x)
  return !helper || parts.length ? sys : null
}


// The main phone page. Shared helpers (key, calls, icons, themes) are in common.js.
let data = null
// The cards slide in once when the page opens, not on every refresh (see body.intro in app.css).
let timer = 0
let lastSig = ''
let offline = false
let fails = 0
let needPin = false
const opened = new Set()
const picked = { game: '', out: '' }
const avatars = {}
const arts = {}

async function act(action, arg, extra) {
  say('Sending…')
  try {
    const j = await call('/api/do', Object.assign({ action, arg }, extra || {}))
    say(j.message || 'Done.')
    // The program restarts itself after an update: bring the page back by itself once it answers again.
    if ((action === 'update' || action === 'restart_remote') && /restart/i.test(j.message || '')) {
      reloadWhenBack()
      return
    }
  } catch (err) {
    if (err.status === 401 && err.code === 'pin') {
      unlock = ''
      pinScreen('Your PIN session ended. Enter it again.')
      return
    }
    say(err.message, true)
  }
  setTimeout(refresh, 3000)
}

// -- buttons --------------------------------------------------------------------------

const HOLD_MS = 800
function ping(b) {
  b.classList.remove('ping')
  void b.offsetWidth
  b.classList.add('ping')
}

// A button with a "sure" text must be HELD to fire; a quick tap only shows a hint.
function btn(label, fn, disabled, sure, cls) {
  const b = el('button', 'b' + (cls ? ' ' + cls : '') + (sure ? ' hold' : ''), label)
  b.type = 'button'
  b.disabled = !!disabled
  if (!sure) {
    b.addEventListener('click', () => {
      ping(b)
      fn()
    })
    return b
  }
  b.title = 'Hold to confirm'
  b.setAttribute('aria-label', label + ' (hold to confirm)')
  let t = 0
  const start = () => {
    if (b.disabled || t) return
    b.classList.add('holding')
    t = setTimeout(() => {
      t = 0
      b.classList.remove('holding')
      ping(b)
      if (navigator.vibrate) navigator.vibrate(25)
      fn()
    }, HOLD_MS)
  }
  const stop = () => {
    if (t) {
      clearTimeout(t)
      t = 0
      b.classList.remove('holding')
      say('Keep holding to confirm: ' + sure)
    }
  }
  b.addEventListener('pointerdown', (e) => {
    if (!e.button) start()
  })
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, stop)
  b.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
      e.preventDefault()
      start()
    }
  })
  b.addEventListener('keyup', (e) => {
    if (e.key === 'Enter' || e.key === ' ') stop()
  })
  b.addEventListener('blur', stop)
  b.addEventListener('contextmenu', (e) => e.preventDefault())
  b.addEventListener('click', (e) => e.preventDefault())
  return b
}

// Press and hold, then slide to an option and let go to pick it. A quick tap opens the menu so you can tap an option.
function slideMenu(trigger, getItems) {
  const HOLD = 260
  let t = 0
  let mode = ''
  let menu = null
  let dim = null
  let els = []
  let items = []
  let hi = -1
  function mark(i) {
    if (i === hi) return
    hi = i
    els.forEach((x, j) => x.classList.toggle('on', j === i))
    if (i >= 0 && navigator.vibrate) navigator.vibrate(8)
  }
  function hit(x, y) {
    const n = document.elementFromPoint(x, y)
    const it = n && n.closest ? n.closest('.sm-item') : null
    return it && menu && menu.contains(it) ? els.indexOf(it) : -1
  }
  function close() {
    clearTimeout(t)
    t = 0
    if (menu) menu.remove()
    if (dim) dim.remove()
    menu = null
    dim = null
    els = []
    items = []
    hi = -1
    mode = ''
    trigger.setAttribute('aria-expanded', 'false')
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('pointerdown', onOutside, true)
  }
  function choose(i) {
    const it = items[i]
    close()
    if (it && it.run) it.run()
  }
  function onKey(e) {
    if (!menu) return
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      trigger.focus()
      return
    }
    const k = els.indexOf(document.activeElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      els[(k + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length].focus()
    }
    if ((e.key === 'Enter' || e.key === ' ') && k >= 0) {
      e.preventDefault()
      choose(k)
    }
  }
  function onOutside(e) {
    if (mode === 'tap' && menu && !menu.contains(e.target) && !trigger.contains(e.target)) close()
  }
  function build(m) {
    items = getItems()
    if (!items.length) return
    mode = m
    dim = el('div', 'sm-dim')
    menu = el('div', 'smenu')
    menu.setAttribute('role', 'menu')
    items.forEach((it, i) => {
      const x = el('div', 'sm-item' + (it.danger ? ' danger' : ''))
      x.setAttribute('role', 'menuitem')
      x.tabIndex = -1
      x.append(el('span', '', it.label))
      if (it.hint) x.append(el('small', '', it.hint))
      x.addEventListener('click', () => {
        if (mode === 'tap') choose(i)
      })
      els.push(x)
      menu.append(x)
    })
    $('overlay').append(dim, menu)
    const r = trigger.getBoundingClientRect()
    const w = menu.offsetWidth
    const h = menu.offsetHeight
    const left = Math.min(Math.max(12, r.right - w), window.innerWidth - w - 12)
    let top = r.bottom + 8
    if (top + h > window.innerHeight - 20) top = Math.max(12, r.top - h - 8)
    menu.style.left = left + 'px'
    menu.style.top = top + 'px'
    trigger.setAttribute('aria-expanded', 'true')
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onOutside, true)
    if (navigator.vibrate) navigator.vibrate(12)
  }
  trigger.classList.add('sm-trig')
  trigger.setAttribute('aria-haspopup', 'menu')
  trigger.setAttribute('aria-expanded', 'false')
  trigger.addEventListener('pointerdown', (e) => {
    if (e.button || trigger.disabled) return
    if (menu && mode === 'tap') {
      close()
      return
    }
    try {
      trigger.setPointerCapture(e.pointerId)
    } catch (x) {
      // Not every browser allows it.
    }
    document.body.dataset.gesture = '1'
    t = setTimeout(() => {
      t = 0
      build('hold')
    }, HOLD)
  })
  trigger.addEventListener('pointermove', (e) => {
    if (menu && mode === 'hold') mark(hit(e.clientX, e.clientY))
  })
  trigger.addEventListener('pointerup', (e) => {
    delete document.body.dataset.gesture
    if (t) {
      clearTimeout(t)
      t = 0
      build('tap')
      return
    }
    if (menu && mode === 'hold') choose(hit(e.clientX, e.clientY))
  })
  trigger.addEventListener('pointercancel', () => {
    delete document.body.dataset.gesture
    clearTimeout(t)
    t = 0
    if (mode === 'hold') close()
  })
  trigger.addEventListener('contextmenu', (e) => e.preventDefault())
  trigger.addEventListener('click', (e) => {
    if (e.detail === 0 && !trigger.disabled) {
      build('tap')
      if (els[0]) els[0].focus()
    }
  })
  return trigger
}

// A big square button with an icon above its label. Same hold-to-confirm rules as btn().
function tile(name, label, fn, opts) {
  const o = opts || {}
  const b = btn(label, fn, o.disabled, o.sure, 'tile' + (o.cls ? ' ' + o.cls : ''))
  b.textContent = ''
  b.append(icon(name), el('span', '', label))
  return b
}

function acc(id, title, content, iconName, onOpen) {
  const d = el('div', 'acc' + (opened.has(id) ? ' open' : ''))
  const h = el('button', 'acc-h')
  h.type = 'button'
  if (iconName) h.append(icon(iconName))
  h.append(el('span', '', title), el('span', 'chev'))
  h.setAttribute('aria-expanded', opened.has(id) ? 'true' : 'false')
  const b = el('div', 'acc-b')
  const inner = el('div', 'acc-in')
  inner.append(content)
  b.append(inner)
  h.addEventListener('click', () => {
    const o = d.classList.toggle('open')
    h.setAttribute('aria-expanded', o ? 'true' : 'false')
    if (o) {
      opened.add(id)
      if (onOpen) onOpen()
    } else opened.delete(id)
  })
  d.append(h, b)
  return d
}

// -- add or remove apps without leaving the home page ----------------------------------------------------------------------
function dropdown(options, value, onPick, disabled, keepLabel, onOpen) {
  const dd = el('div', 'dd')
  const b = el('button', 'dd-btn')
  b.type = 'button'
  b.disabled = !!disabled
  const label = el('span', '', value || 'Nothing here yet')
  b.append(label, el('span', 'chev'))
  const ul = el('ul', 'dd-list')
  ul.setAttribute('role', 'listbox')
  for (const o of options) {
    const li = el('li', o === value ? 'sel' : '')
    li.setAttribute('role', 'option')
    li.append(el('span', '', o))
    li.addEventListener('click', (e) => {
      e.stopPropagation()
      if (!keepLabel) {
        label.textContent = o
        for (const x of ul.children) x.classList.remove('sel')
        li.classList.add('sel')
      }
      dd.classList.remove('open')
      onPick(o)
    })
    ul.append(li)
  }
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    const o = !dd.classList.contains('open')
    for (const x of document.querySelectorAll('.dd.open')) x.classList.remove('open')
    if (o) {
      dd.classList.add('open')
      if (onOpen) onOpen()
    }
  })
  dd.append(b, ul)
  return dd
}
document.addEventListener('click', () => {
  for (const x of document.querySelectorAll('.dd.open')) x.classList.remove('open')
})

// -- confirm box ------------------------------------------------------------------------

let askFn = null
function confirmBox(title, text, label, fn, danger) {
  $('asktitle').textContent = title
  $('asktext').textContent = text
  $('askgo').textContent = label
  $('askgo').classList.toggle('danger', !!danger)
  askFn = fn
  $('ask').hidden = false
  setTimeout(() => $('askcancel').focus(), 60)
}
function closeAsk() {
  $('ask').hidden = true
  askFn = null
}
$('askcancel').addEventListener('click', closeAsk)
$('askgo').addEventListener('click', () => {
  const f = askFn
  closeAsk()
  if (f) f()
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('ask').hidden) closeAsk()
})

// -- pictures (fetched with the key, shown as local blobs, so no outside request is ever made) --

async function ensureAvatar(av, id) {
  if (avatars[id]) {
    av.style.backgroundImage = 'url("' + avatars[id] + '")'
    av.textContent = ''
    return
  }
  if (avatars[id] !== undefined) return
  avatars[id] = ''
  try {
    const blob = await call('/api/avatar')
    if (blob) {
      avatars[id] = URL.createObjectURL(blob)
      for (const a of document.querySelectorAll('.avatar')) {
        a.style.backgroundImage = 'url("' + avatars[id] + '")'
        a.textContent = ''
      }
    }
  } catch (e) {
    delete avatars[id]
  }
}
async function ensureGameArt(node, game, has) {
  if (!has) return
  if (arts[game]) {
    node.style.backgroundImage = 'url("' + arts[game] + '")'
    return
  }
  if (arts[game] !== undefined) return
  arts[game] = ''
  try {
    const blob = await call('/api/gameart', { game })
    if (blob) {
      arts[game] = URL.createObjectURL(blob)
      node.style.backgroundImage = 'url("' + arts[game] + '")'
    }
  } catch (e) {
    delete arts[game]
  }
}

let lastReport = null

// -- the page ---------------------------------------------------------------------------

// -- looks ---------------------------------------------------------------------------------------
// The persistent part of the page: header and footer stay on screen; only the cards between them are swapped.
let shell = null
function ensureShell() {
  const app = $('app')
  if (shell && app.contains(shell.panel)) return shell
  app.textContent = ''
  const panel = el('div', 'panel')
  shell = { panel, top: el('div', 'top-host'), content: el('div', 'content'), foot: el('div', 'foot-host') }
  panel.append(shell.top, shell.content, shell.foot)
  app.append(panel)
  return shell
}


function pinScreen(message) {
  needPin = true
  data = null
  lastSig = ''
  $('banner').hidden = true
  const app = $('app')
  app.textContent = ''
  app.append(
    makePinForm(message, () => {
      needPin = false
      app.textContent = ''
      app.append(el('p', 'loading', 'Connecting to your PC…'))
      refresh()
    }),
  )
}

function pairScreen() {
  const app = $('app')
  app.textContent = ''
  const box = el('div', 'pair panel')
  box.append(el('h1', '', 'Pair this phone again'))
  box.append(el('p', '', 'This phone is not paired with Vibe Hub any more. On the laptop, run Pair-Phone and scan its QR code.'))
  app.append(box)
}

function unreachableScreen() {
  const app = $('app')
  app.textContent = ''
  const box = el('div', 'pair panel')
  box.append(el('h1', '', 'Cannot reach the PC'))
  const ol = el('ol')
  ol.append(el('li', '', 'Is the PC on, and signed in to Windows? A sleeping or turned-off PC cannot answer.'))
  ol.append(el('li', '', 'Is Tailscale turned on, on this phone?'))
  ol.append(el('li', '', 'Still stuck? Open Settings, PC controls, About: Diagnostics tells you what is wrong.'))
  box.append(ol)
  const row = el('div', 'row')
  row.append(btn('Try again', refresh, false, undefined, 'go'))
  box.append(row)
  app.append(box)
}

function ago(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 90) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return m + ' min ago'
  const h = Math.round(m / 60)
  if (h < 48) return h + ' h ago'
  return Math.round(h / 24) + ' days ago'
}

function rowOf(...kids) {
  const r = el('div', 'row')
  r.append(...kids)
  return r
}

let fromCache = false // true while the page shows the state saved from the last visit (the laptop has not answered yet)

function render() {
  const pc = data.pc
  const sh = ensureShell()
  const p = el('div', 'content')
  const helper = !pc.control
  const run = (action, arg) => () => act(action, arg)
  topBar(pc, helper, sh, run)
  if (!helper) {
    p.append(playerBar(pc))
    const steam = steamCard(pc, run)
    if (steam) p.append(steam)
    if (pc.os === 'linux') p.append(soundCard(pc), foldedMode(pc, run), appsCard(pc))
    else p.append(soundCard(pc), bluetoothCard(pc), foldedMode(pc, run), windowsCard(), appsCard(pc))
    const mine = buttonsCard(pc)
    if (mine) p.append(mine)
  }
  const sys = systemCard(pc, helper, run)
  if (sys) p.append(sys)
  commitContent(sh, p)
}

// Swaps the cards (the header and footer stay).
function commitContent(sh, p) {
  sh.content.replaceChildren(...p.childNodes)
}

async function refresh() {
  if (!key || needPin || !active) return
  try {
    const next = await call('/api/state')
    fails = 0
    if (offline) {
      offline = false
      $('banner').hidden = true
      $('root').classList.remove('has-banner')
    }
    data = next
    fromCache = false
    const sig = JSON.stringify(next)
    // Do not redraw under a finger or an open menu: it would replace the button being pressed.
    if (sig === lastSig || document.body.dataset.gesture || document.querySelector('.dd.open,.smenu,.b.holding,.b.busy')) return
    lastSig = sig
    // Kept for the next visit, so the page can appear at once while the laptop is still collecting its answers (never when a PIN is in use).
    try {
      if (!PCK.getUnlock()) localStorage.setItem('vibe_pc_last', JSON.stringify({ at: Date.now(), data: next }))
    } catch (e) {
      // Storage blocked or full: the page just waits for the laptop as before.
    }
    render()
  } catch (err) {
    if (err.status === 429) {
      // Too many wrong tries from this address: the key is probably fine, so keep it and wait.
      say(err.message, true)
      return
    }
    if (err.status === 401 && err.code === 'pin') {
      PCK.setUnlock('')
      try {
        localStorage.removeItem('vibe_pc_u')
      } catch (e) {
        // Ignore.
      }
      pinScreen('')
      return
    }
    if (err.status === 401) {
      try {
        localStorage.removeItem('vibe_pc_last')
      } catch (e) {
        // Ignore.
      }
      data = null
      pairScreen()
      return
    }
    fails++
    if (!data) {
      unreachableScreen()
      return
    }
    offline = true
    $('banner').textContent = 'Waiting for the PC to answer…'
    $('banner').hidden = false
  }
}

// Polling is gentle: nothing while the page is hidden, every 15 s normally, every 45 s while a game runs.
function schedule() {
  clearTimeout(timer)
  if (!key) return
  const playing = data && data.pc && data.pc.steam && data.pc.steam.playing
  const wait = offline || !data ? 5000 : playing ? 45000 : 15000
  timer = setTimeout(async () => {
    if (!document.hidden && active) await refresh()
    schedule()
  }, wait)
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && key && active) refresh()
})

let active = false
function start() {
  if (!data) {
    $('root').classList.add('intro')
    setTimeout(() => $('root').classList.remove('intro'), 1500)
  }
  // Called when the PC tab is open: paint the last state we saw right away (if fresh enough), then let the laptop's answer replace it.
  active = true
  if (data) {
    refresh()
    schedule()
    return
  }
  try {
    const c = JSON.parse(localStorage.getItem('vibe_pc_last') || 'null')
    if (c && c.data && c.data.pc && Date.now() - c.at < 6 * 3600 * 1000) {
      data = c.data
      fromCache = true
      offline = true
      $('banner').textContent = 'Updating…'
      $('banner').hidden = false
      render()
    }
  } catch (e) {
    // No saved state: the normal "Connecting…" screen stays until the first answer.
  }
  refresh()
  schedule()
}
function stop() {
  active = false
  clearTimeout(timer)
}
window.PCUI = { start, stop, refresh: () => { lastSig = ''; return refresh() } }

})()
