'use strict'
// The pages: the bottom bar switches Home, PC, Code, Away and Settings; Code has three parts (Projects, Services, Console).
// A page's loader runs the first time it opens. Page names for showTab: home, pc, code, away, settings, projects, services, console.
const tabLoaders = new Map()
const tabsOpened = new Set()
const TABS = ['home', 'pc', 'code', 'away', 'settings']
const SUBS = ['projects', 'services', 'console']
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

function showTab(name) {
  let sub = ''
  if (SUBS.includes(name)) {
    sub = name
    name = 'code'
  }
  if (!TABS.includes(name)) name = 'home'
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)))
  for (const t of TABS) document.getElementById(`tab-${t}`).hidden = t !== name
  if (name === 'pc') window.PCUI?.start()
  else window.PCUI?.stop()
  openOnce(name)
  if (name === 'code') showSub(sub || currentSub)
  try {
    localStorage.setItem('hub-tab', sub || name)
  } catch {
    // the tab is just not remembered
  }
  window.scrollTo(0, 0)
}

document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)))
document.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.sub)))
// Wait until every script has registered its page; a link ending in #services opens it, otherwise the page you were on last time.
document.addEventListener('DOMContentLoaded', () => {
  let want = location.hash.slice(1)
  if (!TABS.includes(want) && !SUBS.includes(want)) {
    try {
      want = localStorage.getItem('hub-tab') || 'home'
    } catch {
      want = 'home'
    }
  }
  showTab(want)
})
