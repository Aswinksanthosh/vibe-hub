'use strict'
// "Restart everything": pull all projects, update Remote PC, restart the programs and the hub. Runs on the laptop in the
// background; this page only starts it and watches the progress (and keeps watching while the hub itself restarts).
let eBusy = false

function paintE(state) {
  $('eprog').hidden = !state
  if (!state) return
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
  $('enote').textContent = state.done ? (state.notes?.length ? state.notes.join(' ') : state.steps.some((s) => s.status === 'failed') ? 'Finished, with problems (see the crosses).' : 'All done.') : 'Working... keep this page open.'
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
      $('enote').textContent = `Waiting for the laptop to answer again (the hub is restarting)... ${lost * 2}s`
      if (lost > 40) return void ($('enote').textContent = 'The hub did not answer for a while. Reload this page; if it stays down, check the laptop.')
    }
  }
}

$('eall').addEventListener('click', async () => {
  if (eBusy) return
  if (!confirm('Pull the newest code for every project and restart Remote PC, Remote TV, Vibe Edit and this hub? They are unavailable for about half a minute.')) return
  eBusy = true
  $('eall').disabled = true
  try {
    await api('/api/everything/start')
    $('eprog').hidden = false
    $('enote').textContent = 'Starting...'
    await watchE()
  } catch (err) {
    $('eprog').hidden = false
    $('esteps').replaceChildren()
    $('enote').textContent = err.message
  }
  $('eall').disabled = false
  eBusy = false
})

// If an update is already running (or just finished) when the page opens, show it.
api('/api/everything/status').then(({ state }) => {
  if (state && state.running) {
    eBusy = true
    $('eall').disabled = true
    paintE(state)
    watchE().then(() => {
      $('eall').disabled = false
      eBusy = false
    })
  } else if (state && state.done && Date.now() - state.finishedAt < 10 * 60_000) paintE(state)
}, () => {})
