'use strict'
// The Project Manager part of the top menu: the projects board (built live by this hub from the private vault list and each project's
// context.md), shown inside this page. Only this page may frame it (see the board's own security header).
let boardLoaded = false

function loadBoard() {
  if (boardLoaded) return
  boardLoaded = true
  const frame = $('board-frame')
  frame.src = `/board/?k=${encodeURIComponent(key)}`
  frame.hidden = false
}

// The intro for a new AI chat: one line + the last 48 hours. Shown here so you can read what you are about to paste, then copied with one tap.
async function loadIntro() {
  const out = $('intro-text')
  const btn = $('intro-copy')
  const note = $('intro-note')
  out.textContent = 'Reading your projects…'
  try {
    const d = await api('/api/intro')
    out.textContent = d.text
    btn.disabled = false
    note.textContent = 'Only commit titles are used, never file contents. The private vault is left out.'
  } catch (err) {
    out.textContent = ''
    note.textContent = err.message
  }
}
$('intro-copy').addEventListener('click', async () => {
  const ok = await window.PCK?.copyText($('intro-text').textContent)
  $('intro-note').textContent = ok ? 'Copied. Paste it as your first message.' : 'Could not copy here. Press and hold the text above to copy it.'
})

registerTab('board', () => {
  loadBoard()
  loadIntro()
})
