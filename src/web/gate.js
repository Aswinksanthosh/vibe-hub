'use strict'
// "Off until it is known to work". Every button for something that may not exist on this laptop (a program that is not installed,
// a part that needs Windows) starts OFF (dim, grey, not pressable). About half a second after the page opens, the laptop says which ones
// really work: those slowly light up one after another; the rest stay visible but off, and tapping one says why.
// Elements opt in with data-gate="<name>" (see /api/availability), or are handed to Gate.item(el, ok, reason).
const Gate = (() => {
  const MIN_MS = 650 // stay off at least this long, so the turn-on is always seen
  const STEP_MS = 190 // one button after another
  const BASE = { bottombar: 380, subnav: 260 } // the bottom bar and the Code parts light up a little after the top menu
  const t0 = performance.now()
  let release
  const ready = new Promise((r) => (release = r))

  function off(el, reason) {
    el.classList.add('gate', 'off')
    if (reason) {
      el.dataset.reason = reason
      el.title = reason
    }
    el.setAttribute('aria-disabled', 'true')
  }

  function on(el, delay = 0) {
    setTimeout(() => {
      el.classList.remove('off')
      el.removeAttribute('aria-disabled')
      el.removeAttribute('title')
      delete el.dataset.reason
      el.classList.add('powering')
      const done = () => el.classList.remove('powering')
      el.addEventListener('animationend', (e) => e.animationName === 'powerOn' && done(), { once: true })
      setTimeout(done, 3200)
    }, delay)
  }

  /** True when the element is off (and says why when it knows). Used by the menus before they switch page. */
  function blocked(el) {
    if (!el.classList.contains('off')) return false
    const why = el.dataset.reason
    if (why && window.PCK) PCK.say(why, true)
    return true
  }

  /** Something that is created later (a card): off first, then on or staying off once the laptop has answered. */
  async function item(el, ok, reason, delay = 0) {
    el.classList.add('gate', 'off')
    await ready
    if (ok) on(el, delay)
    else off(el, reason)
  }

  async function start() {
    const els = [...document.querySelectorAll('[data-gate]')]
    let items = null
    try {
      items = (await api('/api/availability')).items
    } catch {
      items = null // no answer: do not lock anyone out, everything lights up
    }
    await new Promise((r) => setTimeout(r, Math.max(0, MIN_MS - (performance.now() - t0))))
    for (const el of els) {
      const a = items ? items[el.dataset.gate] : { ok: true }
      const parent = el.parentElement
      const delay = Array.prototype.indexOf.call(parent.children, el) * STEP_MS + (BASE[parent.id] ?? 0)
      if (!a || a.ok) on(el, delay)
      else off(el, a.reason)
    }
    release()
    // if the page being shown belongs to a button that stayed off, go back to the hub's Code page
    const shown = document.querySelector('[data-app][aria-selected="true"]')
    if (shown?.classList.contains('off')) showTab('code')
    for (const sel of ['[data-tab][aria-selected="true"]', '[data-sub][aria-selected="true"]']) {
      const cur = document.querySelector(sel)
      if (cur?.classList.contains('off')) showTab('code')
    }
  }

  // every gated button is off from the very first paint (the classes are in the page), whatever the script does
  document.querySelectorAll('[data-gate]').forEach((el) => el.classList.add('gate', 'off'))
  document.addEventListener('DOMContentLoaded', start)
  return { item, blocked, off, on }
})()
