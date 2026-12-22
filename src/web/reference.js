'use strict'
// The Reference tab: Links, Tasks (at most 5) and Repos, read from the vault's links.md, todo.md and repos.md. Read only.
// Shares `api`, `$` (app.js) and `registerTab` (tabs.js) as page-wide names. Text is always set with textContent (never as HTML).
function refEl(tag, text, cls) {
  const e = document.createElement(tag)
  if (text !== undefined) e.textContent = text
  if (cls) e.className = cls
  return e
}

function refItem(title, note, url) {
  const li = refEl('li')
  if (url) {
    const a = refEl('a', title)
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    li.append(a)
  } else li.append(refEl('strong', title))
  if (note) li.append(refEl('small', note))
  return li
}

function refGroups(box, cats, empty, link) {
  box.replaceChildren()
  if (!cats.length) return box.append(refEl('p', empty, 'hint'))
  for (const c of cats) {
    box.append(refEl('h3', c.name))
    const ul = refEl('ul')
    for (const i of c.items) ul.append(link ? refItem(i.title, i.note, i.url) : refItem(i.name, i.note))
    box.append(ul)
  }
}

async function refLoad() {
  const boxes = [$('reflinks'), $('reftasks'), $('refrepos')]
  let d
  try {
    d = await api('/api/reference')
  } catch (err) {
    for (const b of boxes) b.replaceChildren(refEl('p', err.message, 'hint bad'))
    return
  }
  if (d.error) {
    for (const b of boxes) b.replaceChildren(refEl('p', d.error, 'hint bad'))
    return
  }
  refGroups($('reflinks'), d.links, 'No links yet. Add a file named links.md to your private vault: a "## Category" heading, then one line per link like "- [Name](https://example.com) - note".', true)
  const t = $('reftasks')
  t.replaceChildren()
  if (!d.tasks.length) t.append(refEl('p', 'Nothing to do. Add "- [ ] something" lines to todo.md in your vault.', 'hint'))
  else {
    const ul = refEl('ul')
    for (const x of d.tasks) ul.append(refItem(x))
    t.append(ul)
    if (d.moreTasks) t.append(refEl('p', `${d.moreTasks} more in todo.md (only the first 5 show here).`, 'hint small-hint'))
  }
  refGroups($('refrepos'), d.repos, 'No repos yet. Add "- [ ] **owner/name** - note" lines under a "## Category" heading in repos.md.', false)
}

registerTab('reference', refLoad)
