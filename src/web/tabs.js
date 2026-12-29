'use strict'
// Two levels of menu. The bottom bar (always visible) has three tabs: Code, Gaming, Tasks. Each tab has its own row of small tabs at the top of the page.
//   Code:   Console | Projects | Services | Setup (the things used rarely)
//   Gaming: Record | Controls | Power | Away | Nvidia | Start-up
//   Tasks:  Live Tasks (embedded /mind live task dashboard; Reference backend stays intact)
// Every block of the page carries data-view="tab/sub" and is shown only for that view. A page's loader runs the first time a view that needs it opens.
// Old names still work for showTab: code, projects, services, console, settings, away, record, home ("pc" no longer exists: it opens Projects).
const TABS = { code: ['console', 'projects', 'services', 'setup'], gaming: ['record', 'controls', 'power', 'away', 'nvidia', 'startup'], reference: ['tasks', 'links', 'repos', 'try', 'mind'] }
// which loaders (registerTab names) a view needs; they run once
const LOADS = {
  'code/console': ['console'],
  'code/projects': [],
  'code/services': ['services'],
  'code/setup': ['settings', 'boot', 'setup'],
  'gaming/record': ['record'],
  'gaming/controls': ['controls'],
  'gaming/power': ['settings'],
  'gaming/away': ['away'],
  'gaming/nvidia': ['away'],
  'gaming/startup': ['settings'],
  'reference/links': ['reference'],
  'reference/tasks': ['reference'],
  'reference/repos': ['reference'],
  'reference/try': ['trylist'],
  'reference/mind': [],
}
const OLD = { home: 'code/projects', code: '', projects: 'code/projects', services: 'code/services', console: 'code/console', settings: 'code/setup', away: 'gaming/away', record: 'gaming/record', pc: 'code/projects', tasks: 'reference/tasks' }
const tabLoaders = new Map()
const tabsOpened = new Set()
const lastSub = { code: 'projects', gaming: 'power', reference: 'tasks' }
let currentView = ''

function registerTab(name, onFirstOpen) {
  tabLoaders.set(name, onFirstOpen)
}

function openOnce(name) {
  if (tabsOpened.has(name)) return
  tabsOpened.add(name)
  tabLoaders.get(name)?.()
}

function resolveView(name) {
  let v = Object.hasOwn(OLD, name) ? OLD[name] : name
  if (!v && TABS[name]) v = `${name}/${lastSub[name]}`
  if (!v) v = `code/${lastSub.code}`
  if (TABS[v]) v = `${v}/${lastSub[v]}`
  const [tab, sub] = v.split('/')
  return TABS[tab]?.includes(sub) ? `${tab}/${sub}` : `code/${lastSub.code}`
}

/** Show one view: `code/projects`, or an old name. */
function showTab(name) {
  const view = resolveView(name)
  const [tab, sub] = view.split('/')
  lastSub[tab] = sub
  currentView = view
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)))
  document.querySelectorAll('.subrow').forEach((r) => (r.hidden = r.dataset.for !== tab))
  document.querySelectorAll('[data-sub]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sub === view)))
  document.querySelectorAll('[data-view]').forEach((el) => (el.hidden = el.dataset.view !== view))
  for (const l of LOADS[view] || []) openOnce(l)
  // the instant replay page keeps timers running only while it is on screen
  if (view === 'gaming/record') window.REC?.shown()
  else window.REC?.hide()
  try {
    localStorage.setItem('hub-tab', view)
  } catch {
    // the page is just not remembered
  }
  window.scrollTo(0, 0)
}

// a button that is off (not installed here, or still waiting for the laptop's answer) does not switch page; it only says why
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => !Gate.blocked(b) && showTab(b.dataset.tab)))
document.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => !Gate.blocked(b) && showTab(b.dataset.sub)))
// Wait until every script has registered its page; a link ending in #services opens it, otherwise the page you were on last time.
document.addEventListener('DOMContentLoaded', () => {
  let want = location.hash.slice(1)
  const known = (n) => Object.hasOwn(OLD, n) || Boolean(TABS[n]) || Object.keys(LOADS).includes(n)
  if (!known(want)) {
    try {
      want = localStorage.getItem('hub-tab') || 'code'
    } catch {
      want = 'code'
    }
  }
  showTab(known(want) ? want : 'code')
})
