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

// one colour per category (eight colours that all work on the dark page), in the order the categories appear in repos.md.
// A long heading such as 'Design (from "a video title")' shows only the part before the bracket; the full text is the tooltip.
const TAG_COLOURS = 8
const shortName = (name) => name.split(' (')[0].trim() || name

// Repos: a row of tap-to-filter chips (All + one per category), then every repo with a coloured tag of its category.
function refRepos(box, cats) {
  box.replaceChildren()
  if (!cats.length) return box.append(refEl('p', 'No repos yet. Add "- [ ] **owner/name** - note" lines under a "## Category" heading in repos.md.', 'hint'))
  const chips = refEl('div', undefined, 'chips')
  const groups = []
  const tagOf = (c) => `tag-${cats.indexOf(c) % TAG_COLOURS}`
  const pick = (name) => {
    for (const c of chips.children) c.setAttribute('aria-pressed', String((c.dataset.cat || '') === name))
    for (const g of groups) g.el.hidden = name !== '' && g.name !== name
  }
  const all = refEl('button', `All (${cats.reduce((n, c) => n + c.items.length, 0)})`, 'chip')
  all.type = 'button'
  all.dataset.cat = ''
  all.addEventListener('click', () => pick(''))
  chips.append(all)
  for (const c of cats) {
    const b = refEl('button', `${shortName(c.name)} (${c.items.length})`, `chip ${tagOf(c)}`)
    b.type = 'button'
    b.title = c.name
    b.dataset.cat = c.name
    b.addEventListener('click', () => pick(c.name))
    chips.append(b)
  }
  box.append(chips)
  for (const c of cats) {
    const wrap = refEl('div', undefined, `group ${tagOf(c)}`)
    const ul = refEl('ul')
    for (const i of c.items) {
      const li = refItem(i.name, i.note)
      li.prepend(refEl('span', shortName(c.name), `tag ${tagOf(c)}`))
      ul.append(li)
    }
    const h = refEl('h3', shortName(c.name))
    h.title = c.name
    wrap.append(h, ul)
    box.append(wrap)
    groups.push({ name: c.name, el: wrap })
  }
  pick('')
}

// the pages this Hub serves from your vault: they are links now, not big cards
function hubLinks() {
  const k = encodeURIComponent(key)
  return {
    name: 'On this laptop',
    items: [
      { title: 'Diary App', url: `/diary/?k=${k}`, note: 'Your diary, straight from the vault. Nothing is copied or sent anywhere.' },
      { title: 'PR Plan', url: `/prplan/?k=${k}`, note: 'Your PR pathway notes, from the vault.' },
      { title: 'Projects board', url: `/board/?k=${k}`, note: 'Status, what was done lately, what is next. Built fresh when you open it.' },
    ],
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
  refGroups($('reflinks'), [hubLinks(), ...d.links], 'No links yet. Add a file named links.md to your private vault: a "## Category" heading, then one line per link like "- [Name](https://example.com) - note".', true)
  const t = $('reftasks')
  t.replaceChildren()
  if (!d.tasks.length) t.append(refEl('p', 'Nothing to do. Add "- [ ] something" lines to todo.md in your vault.', 'hint'))
  else {
    const ul = refEl('ul')
    for (const x of d.tasks) ul.append(refItem(x))
    t.append(ul)
    if (d.moreTasks) t.append(refEl('p', `${d.moreTasks} more in todo.md (only the first 5 show here).`, 'hint small-hint'))
  }
  refRepos($('refrepos'), d.repos)
}

registerTab('reference', refLoad)
