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

registerTab('board', loadBoard)
