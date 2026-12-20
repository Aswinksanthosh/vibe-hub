'use strict'
// Two menus. The TOP menu picks the program: Vibe Hub, Remote PC or Project Manager. The BOTTOM bar (only for Vibe Hub) picks its section:
// Code, Away or Settings; Code has three parts (Projects, Services, Console). A page's loader runs the first time it opens.
// Names for showTab: code, away, settings, projects, services, console, pc, board ("home" is the old name of code).
const tabLoaders = new Map()
const tabsOpened = new Set()
const HUB_TABS = ['code', 'away', 'settings']
const SUBS = ['projects', 'services', 'console']
let lastHub = 'code'
let currentSub = 'projects'

function registerTab(name, onFirstOpen) {
  tabLoaders.set(name, onFirstOpen)
}

function openOnce(name) {
  if (tabsOpened.has(name)) return
  tabsOpened.add(name)
  tabLoaders.get(name)?.()
}

function showSub(name) {
  currentSub = name
  document.querySelectorAll('[data-sub]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sub === name)))
  for (const s of SUBS) document.getElementById(`sub-${s}`).hidden = s !== name
  openOnce(name)
}

function showApp(app) {
  document.querySelectorAll('[data-app]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.app === app)))
  document.getElementById('tab-pc').hidden = app !== 'pc'
  document.getElementById('tab-board').hidden = app !== 'board'
  for (const t of HUB_TABS) document.getElementById(`tab-${t}`).hidden = app !== 'hub' || t !== lastHub
  document.getElementById('bottombar').hidden = app !== 'hub'
  document.body.classList.toggle('with-bottom', app === 'hub')
  if (app === 'pc') window.LPC ? window.LPC.open() : window.PCUI?.start()
  else window.PCUI?.stop()
  if (app === 'pc' || app === 'board') {
    const first = !tabsOpened.has(app)
    openOnce(app)
    if (app === 'board' && !first) window.PM?.shown()
  }
}

function showTab(name) {
  if (name === 'home') name = 'code'
  let remember = name
  if (name === 'pc' || name === 'board') showApp(name)
  else {
    let sub = ''
    if (SUBS.includes(name)) {
      sub = name
      name = 'code'
    }
    if (!HUB_TABS.includes(name)) name = 'code'
    lastHub = name
    document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)))
    showApp('hub')
    openOnce(name)
    if (name === 'code') showSub(sub || currentSub)
    remember = sub || name
  }
  try {
    localStorage.setItem('hub-tab', remember)
  } catch {
    // the page is just not remembered
  }
  window.scrollTo(0, 0)
}

// a button that is off (not installed here, or still waiting for the laptop's answer) does not switch page; it only says why
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => !Gate.blocked(b) && showTab(b.dataset.tab)))
document.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => !Gate.blocked(b) && showTab(b.dataset.sub)))
document.querySelectorAll('[data-app]').forEach((b) =>
  b.addEventListener('click', () => {
    if (Gate.blocked(b)) return
    const app = b.dataset.app
    showTab(app === 'hub' ? (lastHub === 'code' ? currentSub : lastHub) : app)
  }),
)
// Wait until every script has registered its page; a link ending in #services opens it, otherwise the page you were on last time.
document.addEventListener('DOMContentLoaded', () => {
  let want = location.hash.slice(1)
  const known = (n) => ['pc', 'board', 'home', ...HUB_TABS, ...SUBS].includes(n)
  if (!known(want)) {
    try {
      want = localStorage.getItem('hub-tab') || 'code'
    } catch {
      want = 'code'
    }
  }
  showTab(known(want) ? want : 'code')
})
