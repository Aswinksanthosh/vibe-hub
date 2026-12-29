'use strict'
// "Restart everything": pull all projects, restart the programs and the hub (Remote PC is inside the hub). Runs on the laptop in the
// background; this page only starts it and watches the progress (and keeps watching while the hub itself restarts).
let eBusy = false

let showDone = false // the finished log stays folded away until the little badge is tapped
function paintE(state) {
  if (!state) {
    $('eprog').hidden = true
    $('ebadge').hidden = true
    return
  }
  const failedCount = state.steps.filter((x) => x.status === 'failed').length
  // while it runs: a one-line strip. When it is over: nothing, or just a small badge in the header if something went wrong.
  $('eprog').hidden = state.done && !showDone
  $('ebadge').hidden = !(state.done && failedCount)
  $('ebadge').textContent = `${failedCount} problem${failedCount === 1 ? '' : 's'}`
  const ul = $('esteps')
  ul.replaceChildren()
  for (const s of state.steps) {
    const li = document.createElement('li')
    li.className = s.status === 'ok' ? 'ok' : s.status === 'running' ? 'run' : s.status === 'skipped' ? 'skip' : 'bad'
    li.append(document.createTextNode(s.label))
    if (s.message && s.status !== 'ok') {
      const small = document.createElement('small')
      small.textContent = s.message
      li.append(small)
    }
    ul.append(li)
  }
  const bad = state.steps.filter((s) => s.status === 'failed').length
  $('enote').textContent = state.done ? (bad ? `Restart finished: ${bad} problem${bad === 1 ? '' : 's'}.` : 'Restart finished: all good.') : 'Restart: working... keep this page open.'
}

async function watchE() {
  let lost = 0
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500))
    try {
      const { state } = await api('/api/everything/status')
      lost = 0
      paintE(state)
      if (!state || state.done) {
        // After the hub restarted the page may have lost contact just before the end: one more look settles it.
        return
      }
    } catch {
      lost++
      $('enote').textContent = `Restart: waiting for the hub (${lost * 2}s)...`
      if (lost > 40) return void ($('enote').textContent = 'The hub did not answer for a while. Reload this page; if it stays down, check the laptop.')
    }
  }
}

function lockE(on) {
  $('eall').disabled = on
  document.querySelectorAll('.pbtn').forEach((b) => (b.disabled = on))
}

/** Starts a run on the laptop: the whole thing (body {}) or one project (body { only, pull }). Shows the progress at the top. */
async function startRun(body, question) {
  if (eBusy) return
  if (!confirm(question)) return
  eBusy = true
  lockE(true)
  try {
    await api('/api/everything/start', body)
    $('eprog').hidden = false
    $('enote').textContent = 'Restart: starting...'
    await watchE()
  } catch (err) {
    $('eprog').hidden = false
    $('esteps').replaceChildren()
    $('enote').textContent = err.message
  }
  lockE(false)
  eBusy = false
}

$('ebadge').addEventListener('click', () => {
  showDone = !showDone
  $('eprog').hidden = !showDone
  $('esteps').hidden = false
  $('etoggle').textContent = 'Hide'
})
$('etoggle').addEventListener('click', () => {
  $('esteps').hidden = !$('esteps').hidden
  $('etoggle').textContent = $('esteps').hidden ? 'Details' : 'Hide'
})
// On Linux (Bazzite) the button updates the hub alone; the other programs are Windows tasks that do not exist there.
let eLinux = false
api('/api/availability').then((r) => { eLinux = !!(r.items && r.items.services && !r.items.services.ok) }).catch(() => {})
$('eall').addEventListener('click', () => startRun({ skip: window.vhSkippedRepos ? window.vhSkippedRepos() : [] }, eLinux
  ? 'Pull the newest Vibe Hub code and restart the hub? It is unavailable for about half a minute.'
  : 'Pull the newest code for your selected projects and restart Remote TV, Vibe Edit and this hub (the PC controls are inside it)? They are unavailable for about half a minute.'))

// If an update is already running (or just finished) when the page opens, show it.
api('/api/everything/status').then(({ state }) => {
  if (state && state.running) {
    eBusy = true
    lockE(true)
    paintE(state)
    watchE().then(() => {
      lockE(false)
      eBusy = false
    })
  } else if (state && state.done && Date.now() - state.finishedAt < 10 * 60_000) paintE(state)
}, () => {})
