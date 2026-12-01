'use strict'
// Tabs: buttons carry data-tab="name", panels have id="tab-name". A tab's loader runs the first time it opens.
const tabLoaders = new Map()
const tabsOpened = new Set()

function registerTab(name, onFirstOpen) {
  tabLoaders.set(name, onFirstOpen)
}

function showTab(name) {
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)))
  document.querySelectorAll('[id^="tab-"]').forEach((p) => (p.hidden = p.id !== `tab-${name}`))
  if (!tabsOpened.has(name)) {
    tabsOpened.add(name)
    tabLoaders.get(name)?.()
  }
}

document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)))
// Wait until every script has registered its tab, so a link ending in #services opens it properly.
document.addEventListener('DOMContentLoaded', () => {
  const hashTab = location.hash.slice(1)
  showTab(document.getElementById(`tab-${hashTab}`) ? hashTab : 'home')
})
