'use strict'
// The Project Manager page of the bottom bar (Board): made for the OWNER, to track what to do next. Two tabs: To do (one list you can tick, edit,
// drag and delete) and Repos to try (names, links and a short description of repositories you want to try later). Both are small Markdown lists in the
// private vault (todo.md, repos.md), see lists.js.
const PM_TABS = ['todo', 'repos']
let pmCurrent = 'todo'

function showPm(name) {
  if (!PM_TABS.includes(name)) name = 'todo'
  pmCurrent = name
  document.querySelectorAll('[data-pm]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.pm === name)))
  for (const t of PM_TABS) $('pm-' + t).hidden = t !== name
  if (!Lists.pending(name)) Lists.load(name)
  try {
    localStorage.setItem('hub-pm', name)
  } catch {
    // just not remembered
  }
}
document.querySelectorAll('[data-pm]').forEach((b) => b.addEventListener('click', () => showPm(b.dataset.pm)))

// every time the Project Manager is opened again, its page is read again (an AI may have changed the files meanwhile)
window.PM = {
  shown: () => showPm(pmCurrent),
  // a task's repo chip: show that repo's description
  async openRepo(name) {
    showPm('repos')
    await Lists.load('repos')
    Lists.openRepo(name)
  },
}
registerTab('board', () => {
  let want = 'todo'
  try {
    want = localStorage.getItem('hub-pm') || 'todo'
  } catch {
    want = 'todo'
  }
  showPm(want)
})
