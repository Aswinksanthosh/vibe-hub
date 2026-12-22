'use strict'
// The Console tab. Normal mode runs commands as you; Admin mode (PIN + timer) runs them as administrator through the
// elevated helper. Shares `api`, `$` (app.js) and `registerTab` (tabs.js) as page-wide names.
let cmode = 'normal'
let adminToken = ''
let adminUntil = 0
let adminOn = false // the helper says admin mode is on right now
let cJob = null // { id, from }
let cLast = null // the last finished job: { command, status, code, seconds }
let cPoll = 0
const cOut = $('cout')

try {
  adminToken = sessionStorage.getItem('vh-admin') || ''
} catch {
  adminToken = ''
}

function saveToken() {
  try {
    sessionStorage.setItem('vh-admin', adminToken)
  } catch {
    // the token then lives only until the page reloads
  }
}

function cSay(text, bad = false) {
  $('cstatus').textContent = text
  $('cstatus').className = bad ? 'bad' : ''
}

const holdsAdmin = () => adminOn && adminToken !== ''
const shellApi = (op, body = {}) => (cmode === 'admin' ? api(`/api/admin/shell/${op}`, { ...body, token: adminToken }) : api(`/api/shell/${op}`, body))

function left(until) {
  const m = Math.max(0, Math.round((until - Date.now()) / 60000))
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`
}

function paintMode() {
  const admin = cmode === 'admin'
  document.body.classList.toggle('admin', admin && holdsAdmin())
  $('cmode-normal').setAttribute('aria-pressed', String(!admin))
  $('cmode-admin').setAttribute('aria-pressed', String(admin))
  $('cmodehint').textContent = admin ? 'Runs as administrator (full rights).' : 'Runs as you, with normal rights. No PIN.'
  $('cadminbox').hidden = !(admin && !holdsAdmin())
  $('cbanner').hidden = !(admin && holdsAdmin())
  $('crun').hidden = admin && !holdsAdmin()
  if (admin && holdsAdmin()) $('cleft').textContent = left(adminUntil)
  if (admin && !holdsAdmin()) {
    $('carm').disabled = false
    if (adminOn) cSay(`Admin mode is already on (${left(adminUntil)}). Enter the PIN to take control from this phone.`)
  }
}

async function refreshAdmin() {
  try {
    const s = await api('/api/admin/status')
    adminOn = s.armed
    adminUntil = s.until
    if (!s.armed) {
      adminToken = ''
      saveToken()
    }
    if (!s.pinSet && cmode === 'admin') cSay('No admin PIN is set yet. On the laptop, run vibe-hub\'s Install.cmd and choose one.', true)
  } catch (err) {
    adminOn = false
    if (cmode === 'admin') cSay(err.message, true)
  }
  paintMode()
}

async function setMode(mode) {
  cmode = mode
  clearTimeout(cPoll)
  cJob = null
  cOut.hidden = true
  $('cinput').hidden = true
  $('cstop').disabled = true
  $('cgo').disabled = false
  cSay('')
  if (mode === 'admin') await refreshAdmin()
  else paintMode()
  recent()
}

async function arm() {
  const pin = $('cpin').value.trim()
  if (!pin) return cSay('Type the admin PIN.', true)
  $('carm').disabled = true
  cSay('Checking...')
  try {
    const r = await api('/api/admin/arm', { pin, hours: Number($('chours').value) })
    adminToken = r.token
    adminUntil = r.until
    adminOn = true
    saveToken()
    $('cpin').value = ''
    cSay('Admin mode is on.')
  } catch (err) {
    cSay(err.message, true)
  }
  $('carm').disabled = false
  paintMode()
  recent()
}

async function disarm() {
  try {
    await api('/api/admin/disarm', { token: adminToken })
  } catch {
    // it may already be off
  }
  adminToken = ''
  adminOn = false
  saveToken()
  cJob = null
  clearTimeout(cPoll)
  cSay('Admin mode is off.')
  paintMode()
}

function lostAdmin() {
  adminToken = ''
  adminOn = false
  saveToken()
  cJob = null
  clearTimeout(cPoll)
  cSay('Admin mode is off. Turn it on again with the PIN.', true)
  paintMode()
}

function showOutput(text, replace) {
  cOut.hidden = false
  cOut.textContent = replace ? text : (cOut.textContent + text).slice(-150000)
  cOut.scrollTop = cOut.scrollHeight
}

async function poll() {
  if (!cJob) return
  try {
    const j = await shellApi('job', { id: cJob.id, from: cJob.from })
    cJob.from = j.next
    if (j.text) showOutput(j.text, false)
    if (j.status === 'running') {
      cSay(`Running... ${j.seconds}s`)
      $('cinput').hidden = false
      $('cstop').disabled = false
      cPoll = setTimeout(poll, 1000)
      return
    }
    cSay(j.status === 'stopped' ? 'Stopped.' : j.status === 'error' ? 'Could not run.' : `Finished (exit code ${j.code}) in ${j.seconds}s.`, j.status !== 'done' || j.code !== 0)
    cLast = { command: cJob.command, status: j.status, code: j.code, seconds: j.seconds }
    $('chint').textContent = cHintFor(j.status, j.code, cOut.textContent)
    $('cresult').hidden = false
    cJob = null
    $('cinput').hidden = true
    $('cstop').disabled = true
    $('cgo').disabled = false
    recent()
    if ($('cauto').checked) copyOutput(true) // may be refused by the phone when the command took long: then the text is shown to copy by hand
  } catch (err) {
    if (cmode === 'admin' && /Admin mode is off/i.test(err.message)) return lostAdmin()
    cSay(`${err.message} (retrying)`, true)
    cPoll = setTimeout(poll, 3000)
  }
}

async function run() {
  const command = $('ccmd').value.trim()
  if (!command) return cSay('Type a command first.', true)
  $('cgo').disabled = true
  cSay('Starting...')
  try {
    const r = await shellApi('start', { command, project: $('cproj').value })
    cJob = { id: r.id, from: 0, command }
    // the copy buttons are there from the first line of output, not only after the command ends
    cLast = { command, status: 'running', code: null, seconds: 0 }
    $('chint').textContent = ''
    $('cresult').hidden = false
    $('cshare').hidden = true
    showOutput(`$ ${command}\n`, true)
    poll()
  } catch (err) {
    $('cgo').disabled = false
    if (cmode === 'admin' && /Admin mode is off/i.test(err.message)) return lostAdmin()
    cSay(err.message, true)
  }
}

// Copies text; the page is plain http (Tailscale), so the clipboard API may be missing. Then fall back, and if that fails
// too, show the text selected so it can be long-pressed and copied by hand.
async function copyText(text) {
  const box = $('cshare')
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      box.hidden = true
      return true
    }
  } catch {
    // fall through to the older way
  }
  box.hidden = false
  box.readOnly = false // phones will not copy from a read-only box
  box.value = text
  box.focus()
  box.select()
  box.setSelectionRange(0, text.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  box.readOnly = true
  if (ok) box.hidden = true
  return ok
}

async function copyOutput(forClaude) {
  const out = cOut.textContent
  const text = forClaude && cLast ? cClaudeText(cLast.command, cLast.status, cLast.code, cLast.seconds, out) : out
  const ok = await copyText(text)
  cSay(ok ? (forClaude ? 'Copied for Claude (names and keys removed). Paste it into the chat.' : 'Copied.') : 'Could not copy by itself. The text is shown below: long-press it and choose Copy.', !ok)
}

async function sendText(text) {
  if (!cJob) return
  try {
    await shellApi('stdin', { id: cJob.id, text })
    $('cin').value = ''
  } catch (err) {
    cSay(err.message, true)
  }
}

// Shows a past command's output again (the Hub keeps the last 10 commands in memory until it restarts). So an output is not lost
// when the page reloads or the phone refuses the automatic copy.
let cShownOnce = false
async function showJob(j) {
  if (cJob) return cSay('A command is running. Wait for it to end first.', true)
  try {
    const r = await shellApi('job', { id: j.id, from: 0 })
    cLast = { command: j.command, status: r.status, code: r.code, seconds: r.seconds }
    showOutput(`$ ${j.command}\n${r.text || '(no output)'}`, true)
    $('chint').textContent = ''
    $('cresult').hidden = false
    $('cshare').hidden = true
    cSay(r.status === 'running' ? 'Still running (this is the output so far).' : `Earlier output (exit code ${r.code}).`)
  } catch (err) {
    cSay(err.message, true)
  }
}

async function recent() {
  try {
    const { jobs } = await shellApi('list')
    const box = $('crecent')
    box.replaceChildren()
    for (const j of jobs) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'recent'
      b.append(document.createTextNode(j.command))
      const small = document.createElement('small')
      small.textContent = j.status === 'running' ? 'running' : j.status === 'done' ? `exit ${j.code}` : j.status
      b.append(small)
      b.addEventListener('click', () => {
        $('ccmd').value = j.command
        $('ccmd').focus()
      })
      box.append(b)
      const show = document.createElement('button')
      show.type = 'button'
      show.className = 'recent recentshow'
      show.textContent = 'Show output'
      show.addEventListener('click', () => showJob(j))
      box.append(show)
    }
    // the first time the Console opens: the newest finished command's output comes back by itself (it survives a page reload)
    if (!cShownOnce) {
      cShownOnce = true
      if (jobs[0] && jobs[0].status !== 'running' && cOut.hidden && !cJob) showJob(jobs[0])
    }
  } catch {
    // the list is a convenience
  }
}

async function cLoad() {
  try {
    const data = await api('/api/projects', { fetch: false })
    const sel = $('cproj')
    sel.replaceChildren()
    const root = document.createElement('option')
    root.value = ''
    root.textContent = 'Projects folder'
    sel.append(root)
    for (const p of data.projects) {
      const o = document.createElement('option')
      o.value = p.name
      o.textContent = p.name
      sel.append(o)
    }
  } catch {
    // the folder list is optional
  }
  recent()
  paintMode()
  setInterval(() => {
    if (cmode === 'admin' && holdsAdmin()) {
      if (Date.now() >= adminUntil) refreshAdmin()
      else $('cleft').textContent = left(adminUntil)
    }
  }, 30000)
}

$('cmode-normal').addEventListener('click', () => setMode('normal'))
$('cmode-admin').addEventListener('click', () => setMode('admin'))
$('carm').addEventListener('click', arm)
$('coff').addEventListener('click', disarm)
$('cgo').addEventListener('click', () => {
  run()
})

// One button: read the laptop's clipboard (text only, same route and same copy helper as the Remote PC page) and copy it on the phone.
$('csendclip').addEventListener('click', async () => {
  const v = $('cclipin').value
  if (!v) return cSay('Paste something first.', true)
  $('csendclip').disabled = true
  try {
    const j = await api('/api/pc/clipboard', { text: v })
    cSay(j.message || 'Copied on the laptop.')
    $('cclipin').value = ''
  } catch (err) {
    cSay(err.message, true)
  }
  $('csendclip').disabled = false
})
$('cgetclip').addEventListener('click', async () => {
  const get = $('cgetclip')
  const out = $('cclipout')
  get.disabled = true
  try {
    const j = await api('/api/pc/clipboard', {})
    out.value = j.text || ''
    if (!j.text) cSay("The laptop's clipboard has no text.", true)
    else if (await window.PCK.copyText(j.text)) cSay('Copied on your phone.')
    else {
      out.focus()
      out.select()
      cSay('Got it, but your phone did not allow the automatic copy. Hold the selected text and choose Copy.', true)
    }
  } catch (err) {
    cSay(err.message, true)
  }
  get.disabled = false
})
$('ccmd').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || $('cgo').disabled) return
  run()
})
// Clear: empties the command box and the output so the next line can be pasted straight away. A running command keeps
// running (Stop is the button for that); only what is on screen is cleared.
function clearConsole() {
  $('ccmd').value = ''
  $('cin').value = ''
  cOut.textContent = ''
  cOut.hidden = true
  $('cresult').hidden = true
  $('cshare').hidden = true
  $('cshare').value = ''
  if (!cJob) cSay('')
  $('ccmd').focus()
}
$('cclear').addEventListener('click', clearConsole)
// the choice is remembered in this browser only (a convenience; the page works without it)
try {
  $('cauto').checked = localStorage.getItem('vibehub_cauto') === '1'
} catch {
  // storage blocked: stays off
}
$('cauto').addEventListener('change', () => {
  try {
    localStorage.setItem('vibehub_cauto', $('cauto').checked ? '1' : '0')
  } catch {
    // ignore
  }
})
$('ccopy').addEventListener('click', () => copyOutput(false))
$('ccopyclaude').addEventListener('click', () => copyOutput(true))
$('cstop').addEventListener('click', () => cJob && shellApi('kill', { id: cJob.id }).catch((err) => cSay(err.message, true)))
$('csend').addEventListener('click', () => sendText($('cin').value))
$('cin').addEventListener('keydown', (e) => e.key === 'Enter' && sendText($('cin').value))
document.querySelectorAll('#cinput [data-send]').forEach((b) => b.addEventListener('click', () => sendText(b.dataset.send)))
registerTab('console', cLoad)
