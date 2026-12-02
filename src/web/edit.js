'use strict'
// The Vibe Edit part of the top menu: Vibe Edit's own page, shown inside this one (it runs on the same laptop, on its own port).
// It is allowed to be framed only by this page (Vibe Edit's security header names the hub's port). The pairing key for it is the one
// the hub made when it paired itself with Vibe Edit (Set up, automatic), kept in the hub's own folder on this laptop.
let editLoaded = false

async function loadEdit() {
  const note = $('edit-note')
  note.textContent = ''
  let item
  try {
    item = (await api('/api/links/list')).items.find((i) => i.id === 'vibeedit')
  } catch (err) {
    note.textContent = err.message
    return
  }
  const setup = $('edit-setup')
  const frame = $('edit-frame')
  if (!item?.url) {
    setup.hidden = false
    frame.hidden = true
    $('edit-open').hidden = true
    $('edit-auto').hidden = !item?.auto
    if (!item?.auto) setup.querySelector('.hint').textContent = 'Vibe Edit is not linked yet. Open Settings, Programs, and paste its address once.'
    return
  }
  setup.hidden = true
  if (item.running === false) note.textContent = 'Vibe Edit is not running on this laptop. Start it in Code, Services.'
  if (!editLoaded) {
    editLoaded = true
    frame.src = item.url
  }
  frame.hidden = false
  $('edit-link').href = item.url
  $('edit-open').hidden = false
}

$('edit-auto').addEventListener('click', async () => {
  $('edit-auto').disabled = true
  try {
    await api('/api/links/auto', { id: 'vibeedit' })
    editLoaded = false
    await loadEdit()
  } catch (err) {
    $('edit-note').textContent = err.message
  }
  $('edit-auto').disabled = false
})

registerTab('edit', loadEdit)
